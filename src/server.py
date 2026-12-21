"""本机医疗器械资料查询、表单和项目服务。"""

import argparse
import base64
import contextlib
import datetime
import gzip
import json
import os
import re
import shutil
import sqlite3
import subprocess
import threading
import time
import unicodedata
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from socketserver import TCPServer
from urllib.error import HTTPError
from urllib.parse import parse_qs, quote, urlsplit
from urllib.request import ProxyHandler, Request, build_opener

import clinical
import collection
import editions
import markets
import nidc
import pharmacopoeia
from locations import DATA, ROOT, SOURCE, STATE

FIELDS = "d.id,d.name,d.kind,d.source,d.stage,d.ext,d.code,d.year,d.flag,d.mode,d.links,d.reg,d.review,d.size,d.origin,d.folder,d.published,d.manual,d.web,d.copies,d.market"
STAGES = [
    "市场调研",
    "分类界定",
    "立项与策略",
    "设计开发",
    "验证与检验",
    "临床评价",
    "注册申报",
    "质量体系",
    "生产与上市",
    "上市后管理",
    "标准与药典",
    "法规与指南",
    "入门与参考",
    "其他资料",
]


def norm(s):
    return re.sub(r"[\W_]+", "", unicodedata.normalize("NFKC", s).lower())


def connect():
    db = sqlite3.connect(
        (DATA / "library.sqlite").as_uri() + "?mode=ro", uri=True, timeout=10
    )
    db.row_factory = sqlite3.Row
    collection.attach(db)
    return db


def series(db, query, args=()):
    return [dict(r) for r in db.execute(query, args)]


def overview(db, market=None):
    market = None if market == "ALL" else markets.validate(market)
    result = {"stages": STAGES, "market": market}
    # Materialize only the fields needed by the repeated dashboard aggregates.
    db.execute("DROP TABLE IF EXISTS temp.summary")
    db.execute(
        """CREATE TEMP TABLE summary AS
        SELECT id,stage,kind,mode,source,ext,reg,size,review,links,code,origin
        FROM docs WHERE (? IS NULL OR market=?) AND mode<>'网页存档异常'""",
        (market, market),
    )
    result["fixed"] = db.execute("SELECT count(*) FROM legacy").fetchone()[0]
    result["merged"] = db.execute("SELECT sum(copies) FROM legacy").fetchone()[0]
    result["phases"] = {}
    for group in ["0,1,2", "3", "4", "5", "6", "7,8", "9"]:
        ids = group.split(",")
        condition = " OR ".join("instr(stage,?)" for _ in ids)
        result["phases"][group] = dict(
            db.execute(
                "SELECT count(*) total,total(kind='模板与样表') forms,total(origin='official') official,total(mode in ('阅读稿','含 OCR','前页 OCR')) readable FROM summary WHERE "
                + condition,
                [f"|{n}|" for n in ids],
            ).fetchone()
        )
    for key, field in [
        ("formats", "ext"),
        ("types", "kind"),
        ("modes", "mode"),
    ]:
        result[key] = series(
            db,
            f"SELECT {field} label,count(*) n FROM summary GROUP BY {field} ORDER BY n DESC",
        )
    result["sources"] = series(
        db,
        """SELECT source AS label, origin, count(*) AS n,
        sum(kind='标准与目录' AND origin<>'official') AS standards
        FROM summary GROUP BY source,origin ORDER BY n DESC""",
    )
    result["counts"] = [
        db.execute(
            "SELECT count(*) FROM summary WHERE instr(stage,?)", (f"|{i}|",)
        ).fetchone()[0]
        for i in range(14)
    ]
    result["sizes"] = dict(
        db.execute(
            'SELECT count(*) total, total(reg) regs, total(size) bytes, count(review) cases, total(links>0) linked, total(code!="") codes FROM summary'.replace(
                '""', "''"
            )
        ).fetchone()
    )
    if market != "NMPA" or not result["sizes"]["cases"]:
        if market:
            result["sizes"]["linked"] = 0
        result["years"] = []
        result["recent"] = series(
            db,
            """SELECT d.id,d.name,d.source,d.web,d.published,d.kind
            FROM docs d JOIN summary s ON s.id=d.id
            WHERE d.kind<>'目录与说明'
            ORDER BY (d.origin='official') DESC,d.published DESC,d.id DESC LIMIT 5""",
        )
        return result
    result["years"] = series(
        db, "SELECT year,count(*) n FROM cases GROUP BY year ORDER BY year"
    )
    result["recent"] = series(
        db,
        "SELECT id,doc,name,applicant,ids,date,pages,grade,kind FROM cases ORDER BY date DESC,id DESC LIMIT 5",
    )
    return result


def search(db, q):
    if q.get("market") == "ALL":
        q = {**q, "market": None}
    market = markets.validate(q.get("market"))
    clauses = []
    if not q.get("ids") and q.get("mode") != "网页存档异常":
        clauses.append("d.mode<>'网页存档异常'")
    args = []
    for col in ["market", "kind", "source", "ext", "mode", "origin", "folder"]:
        if col == "origin" and q.get(col) == "mine":
            clauses.append("d.origin IN ('fixed','personal')")
        elif q.get(col):
            clauses.append("d." + col + "=?")
            args.append(q[col])
    if q.get("examples"):
        clauses.append("""(d.kind IN ('申报与开发案例','审评报告') OR d.path LIKE '%带示例%'
                        OR d.name LIKE '%案例%' OR d.name LIKE '%示例%'
                        OR d.name LIKE '%case study%')""")
    if q.get("reg"):
        clauses.append("d.reg=1")
        if q.get("localLibrary"):
            clauses.append("d.origin<>'official'")
    if q.get("ocr"):
        clauses.append("d.id IN (SELECT id FROM curated.jobs WHERE state=?)")
        args.append(q["ocr"])
    if q.get("officialText"):
        clauses.append("d.web<>'' AND d.mode='阅读稿'")
    if q.get("flag"):
        clauses.append("d.flag<>''")
    if q.get("link"):
        clauses.append("d.links>0" if market in (None, "NMPA") else "0")
    if q.get("text"):
        clauses.append("d.mode in ('阅读稿','含 OCR','前页 OCR')")
    if q.get("stage"):
        groups = [int(x) for x in q["stage"].split(",") if x.isdigit()]
        if groups:
            clauses.append("(" + " OR ".join("instr(d.stage,?)" for _ in groups) + ")")
            args.extend(f"|{g}|" for g in groups)
    if q.get("ids"):
        ids = [
            editions.resolve(db, int(x)) for x in q["ids"].split(",") if x.isdigit()
        ][:5000]
        clauses.append("d.id IN (" + ",".join("?" * len(ids)) + ")")
        args.extend(ids)
    if q.get("case"):
        clauses.append("d.id IN (SELECT doc FROM refs WHERE cas=?)")
        args.append(int(q["case"]))
    terms = [s for token in q.get("q", "")[:240].split() if (s := norm(token))][:10]
    sort = []
    rank = []
    for word in terms:
        title = "instr(d.terms,?)>0"
        args.append(word)
        if q.get("full") and len(word) >= 3:
            title = (
                "("
                + title
                + " OR d.id IN (SELECT a.canonical FROM main.ft JOIN curated.aliases a ON a.id=ft.rowid WHERE words MATCH ? AND a.canonical NOT IN (SELECT id FROM curated.body) UNION ALL SELECT rowid FROM extra.ft WHERE words MATCH ? UNION ALL SELECT rowid FROM curated.ft WHERE words MATCH ?))"
            )
            args.extend(['"' + word + '"'] * 3)
        clauses.append(title)
        sort.append("(instr(d.terms,?)>0) DESC")
        rank.append(word)
    if terms:
        sort[:0] = ["(d.web<>'') DESC", "(d.id=900001) DESC"]
        sort.insert(0, "(instr(d.terms,?)>0) DESC")
        rank.insert(0, "".join(terms))
        if any(x.isdigit() for x in "".join(terms)):
            db.create_function("clean", 1, norm, deterministic=True)
            sort[:0] = [
                "(clean(d.code)=? OR clean(d.code||d.year)=? OR substr(clean(d.code),-length(?))=?) DESC",
                "(instr(clean(d.code),?)>0) DESC",
                "d.links DESC",
            ]
            rank[:0] = ["".join(terms)] * 5
        if q.get("reg"):
            sort.extend(
                [
                    "(d.kind IN ('指导原则与指南','法规相关资料','标准与目录')) DESC",
                    "d.links DESC",
                ]
            )
        sort.append("length(d.name)")
    if not terms:
        sort.extend(
            [
                "(d.origin IN ('personal','enterprise')) DESC",
                "d.published DESC",
                "CASE WHEN d.folder IS NOT NULL THEN d.id END DESC",
            ]
        )
    if q.get("reg"):
        sort.extend(["(d.flag='') DESC", "d.links DESC"])
    if q.get("kind") == "模板与样表":
        sort.append("(d.source='07-各类模版文件') DESC")
    sort += ["d.size>0 DESC", "d.id"]
    where = " WHERE " + " AND ".join(clauses) if clauses else ""
    count = db.execute("SELECT count(*) FROM docs d" + where, args).fetchone()[0]
    page = max(0, int(q.get("page", 0)))
    limit = max(1, min(100, int(q.get("limit", 30))))
    data = series(
        db,
        "SELECT "
        + FIELDS
        + " FROM docs d"
        + where
        + " ORDER BY "
        + ",".join(sort)
        + " LIMIT ? OFFSET ?",
        args + rank + [limit, page * limit],
    )
    if market and market != "NMPA":
        for item in data:
            item["links"] = 0
    return {"total": count, "rows": data}


def cases(db, q):
    if markets.validate(q.get("market")) not in (None, "NMPA"):
        return []  # Structured technical review reports are from CMDE.
    args = []
    clauses = []
    for col in ["kind", "year", "form"]:
        if q.get(col):
            clauses.append("c." + col + "=?")
            args.append(q[col])
    join = ""
    extra = ""
    if "doc" in q:
        join = " JOIN refs r ON c.id=r.cas"
        clauses.append("r.doc=?")
        args.append(editions.resolve(db, int(q["doc"])))
        extra = ",r.page,r.version"
    words = [norm(t) for t in q.get("q", "").split() if norm(t)]
    if words:
        db.create_function("clean", 1, norm, deterministic=True)
        for word in words[:8]:
            if q.get("full") and len(word) >= 3:
                clauses.append(
                    "(instr(clean(c.name||c.ids||c.applicant),?) OR c.doc IN (SELECT rowid FROM ft WHERE words MATCH ?))"
                )
                args.extend([word, '"' + word + '"'])
            else:
                clauses.append("instr(clean(c.name||c.ids||c.applicant),?)")
                args.append(word)
    where = " WHERE " + " AND ".join(clauses) if clauses else ""
    return series(
        db,
        "SELECT c.id,c.doc,c.name,c.applicant,c.ids,c.date,c.kind,c.grade,c.pages,c.form"
        + extra
        + " FROM cases c"
        + join
        + where
        + " ORDER BY c.date DESC,c.id DESC",
        args,
    )


def detail(db, i, market=None):
    market = None if market == "ALL" else markets.validate(market)
    i = editions.resolve(db, i)
    body = "extra.body" if i >= collection.FIRST_ID else "main.body"
    if (
        i < collection.FIRST_ID
        and db.execute("SELECT 1 FROM curated.body WHERE id=?", (i,)).fetchone()
    ):
        body = "curated.body"
    row = db.execute(
        "SELECT "
        + FIELDS
        + f",d.path,d.meta,b.md FROM docs d LEFT JOIN {body} b ON b.id=d.id WHERE d.id=?",
        (i,),
    ).fetchone()
    if not row:
        raise KeyError(i)
    info = dict(row)
    if market and market != "NMPA":
        info["links"] = 0
    info["meta"] = json.loads(info["meta"])
    if info["origin"] == "official":
        info["attachments"] = info["meta"].pop("attachments", [])
    if info["origin"] == "fixed":
        info["versions"] = series(
            db,
            "SELECT id,version FROM curated.editions WHERE label=(SELECT label FROM curated.editions WHERE id=?) ORDER BY date DESC",
            (i,),
        )
        task = db.execute(
            "SELECT state,page,total,error FROM curated.jobs WHERE id=?", (i,)
        ).fetchone()
        if task:
            info["task"] = dict(task)
        if task and task["state"] == "待核对":
            info["missingPages"] = re.findall(
                r"## PDF 第 (\d+) 页\s+> 此页未识别出文字", info["md"] or ""
            )
        if info["copies"]:
            info["originals"] = series(
                db,
                "SELECT d.id,d.name,d.path FROM main.docs d JOIN curated.aliases a ON a.id=d.id WHERE a.canonical=? AND d.id<>?",
                (i, i),
            )
    if info["code"]:
        info["other"] = series(
            db,
            "SELECT id,name,year,flag FROM docs WHERE code=? AND id!=? AND (? IS NULL OR market=?) ORDER BY year DESC LIMIT 30",
            (info["code"], i, market, market),
        )
    return info


def init_state():
    with contextlib.closing(sqlite3.connect(STATE)) as db:
        db.execute(
            "CREATE TABLE IF NOT EXISTS attachments(id TEXT PRIMARY KEY, owner TEXT, name TEXT, data BLOB)"
        )
        db.execute(
            "CREATE TABLE IF NOT EXISTS records(id TEXT PRIMARY KEY,rev INTEGER,stamp TEXT,payload TEXT)"
        )
        db.commit()


def workspace_records():
    with contextlib.closing(sqlite3.connect(STATE)) as db:
        records = [
            json.loads(r[0])
            for r in db.execute("SELECT payload FROM records ORDER BY stamp DESC")
        ]
    # Resolve earlier bookmarks and notes from the original document, including
    # personal files whose classification may have been corrected since saving.
    if records:
        with contextlib.closing(connect()) as db:
            for item in records:
                if item["type"] == "bookmark":
                    doc = item.get("doc")
                elif item["type"] == "idea" and not item.get("market"):
                    doc = (item.get("source") or {}).get("id")
                else:
                    continue
                if doc is not None:
                    row = db.execute(
                        "SELECT market FROM docs WHERE id=?",
                        (editions.resolve(db, doc),),
                    ).fetchone()
                    if row:
                        item["market"] = row[0]
    return records


def save(data):
    key = data["id"]
    version = int(data.get("rev", 0))
    if not re.fullmatch("[a-zA-Z0-9-]{1,80}", key) or data.get("type") not in (
        "project",
        "draft",
        "bookmark",
        "idea",
    ):
        raise ValueError("记录格式有误")
    with contextlib.closing(sqlite3.connect(STATE, timeout=8)) as db:
        db.execute("BEGIN IMMEDIATE")
        record = db.execute("SELECT rev FROM records WHERE id=?", (key,)).fetchone()
        if (record[0] if record else 0) != version:
            raise FileExistsError("其他窗口已修改这条记录，请重新打开后保存。")
        if data["type"] == "idea":
            keep = []
            for file in data.get("files", []):
                ident = file["id"]
                if not re.fullmatch("[a-zA-Z0-9-]{1,80}", ident):
                    raise ValueError()
                if "base64" in file:
                    blob = base64.b64decode(file.pop("base64"), validate=True)
                    db.execute(
                        "INSERT INTO attachments VALUES (?,?,?,?)",
                        (ident, key, file["name"], blob),
                    )
                elif not db.execute(
                    "SELECT 1 FROM attachments WHERE owner=? AND id=?", (key, ident)
                ).fetchone():
                    raise ValueError()
                keep.append(ident)
            db.execute(
                "DELETE FROM attachments WHERE owner=? AND id NOT IN ("
                + ",".join("?" * len(keep))
                + ")",
                [key, *keep],
            )
        data.update(
            rev=version + 1, stamp=datetime.datetime.now().isoformat(timespec="seconds")
        )
        db.execute(
            "INSERT OR REPLACE INTO records VALUES(?,?,?,?)",
            (key, version + 1, data["stamp"], json.dumps(data, ensure_ascii=False)),
        )
        db.commit()
    return data


class LocalServer(ThreadingHTTPServer):
    def server_bind(self):
        # Avoid waiting for a reverse DNS lookup on a loopback-only service.
        TCPServer.server_bind(self)
        self.server_name, self.server_port = self.server_address


def ollama(path, payload=None):
    url = "http://127.0.0.1:11434/api/" + path
    body = json.dumps(payload, ensure_ascii=False).encode() if payload else None
    return build_opener(ProxyHandler({})).open(
        Request(url, body, {"Content-Type": "application/json"}),
        timeout=180 if payload else 3,
    )


def models():
    with ollama("tags") as resp:
        items = json.load(resp)["models"]
    return [
        {
            "id": m["name"],
            "cloud": bool(m.get("remote_host") or "cloud" in m["name"].lower()),
        }
        for m in items
        if not re.search(
            "embed|bge-|bert|rerank",
            m["name"] + " " + str(m.get("details", {}).get("family", "")),
            re.IGNORECASE,
        )
    ]


INLINE_TYPES = {
    "pdf": "application/pdf",
    "png": "image/png",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "webp": "image/webp",
    "gif": "image/gif",
    "txt": "text/plain; charset=utf-8",
    "csv": "text/plain; charset=utf-8",
    "md": "text/plain; charset=utf-8",
    "markdown": "text/plain; charset=utf-8",
    "json": "text/plain; charset=utf-8",
    "html": "text/html",
    "htm": "text/html",
}
NATIVE_TYPES = {
    "doc",
    "docx",
    "dotx",
    "ppt",
    "pptx",
    "xls",
    "xlsx",
    "rtf",
    "tif",
    "tiff",
    "xmind",
    "vsd",
}


def original_path(db, doc):
    if doc < collection.FIRST_ID and collection.detached(db, "extra."):
        raise KeyError("来源已断开")
    row = db.execute(
        """SELECT path,NULL AS root FROM main.docs WHERE id=?1
        UNION ALL SELECT d.path,f.path FROM extra.entries d JOIN extra.folders f ON d.folder=f.id WHERE d.id=?1""",
        (doc,),
    ).fetchone()
    if not row:
        raise FileNotFoundError()
    root = Path(row["root"]) if row["root"] else SOURCE
    if not root:
        raise FileNotFoundError()
    path = (root / row["path"]).resolve(strict=True)
    if (
        not path.is_relative_to(root.resolve())
        or not path.is_file()
        or not os.access(path, os.R_OK)
    ):
        raise FileNotFoundError()
    if row["root"] and str(path) != row["path"]:
        raise FileNotFoundError()
    return path


def open_document(doc, sidebar):
    with contextlib.closing(connect()) as db:
        row = db.execute("SELECT web FROM docs WHERE id=?", (doc,)).fetchone()
        if row and row["web"]:
            return {"web": row["web"]}
        path = original_path(db, doc)
    ext = path.suffix.lower().lstrip(".")
    if sidebar and ext in INLINE_TYPES.keys() | NATIVE_TYPES:
        return {"path": str(path)}
    if ext in NATIVE_TYPES and Path("/usr/bin/open").is_file():
        result = subprocess.run(["/usr/bin/open", str(path)], timeout=10, check=False)
        if not result.returncode:
            return {"opened": True}
    return {"url": "/original?id=" + str(doc)}


class Handler(BaseHTTPRequestHandler):
    def chat(self, data):
        try:
            model = data["model"]
            if model not in [m["id"] for m in models() if not m["cloud"]]:
                return self.send({"error": "模型已不可用，请重新选择。"}, 400)
            payload = {
                "model": model,
                "messages": data["messages"],
                "stream": True,
                "options": {"num_predict": 2048},
            }
            if data.get("classification"):
                payload["options"].update(temperature=0, num_predict=400)
            if model.startswith("gemma4"):
                payload["think"] = False
            stream = ollama("chat", payload)
        except HTTPError as e:
            return self.send(
                {
                    "error": "模型调用失败，请检查 Ollama 登录状态。"
                    if e.code in (401, 403)
                    else "模型调用失败，请检查 Ollama 的模型状态。"
                },
                502,
            )
        except OSError:
            return self.send({"error": "无法连接 Ollama，请确认本机服务已启动。"}, 503)
        with stream:
            self.send_response(200)
            self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            try:
                for line in stream:
                    chunk = json.loads(line)
                    event = {
                        "text": chunk.get("message", {}).get("content", ""),
                        "done": chunk.get("done", False),
                        "error": chunk.get("error"),
                    }
                    self.wfile.write(json.dumps(event).encode() + b"\n")
            except (OSError, ValueError):
                self.wfile.write(
                    json.dumps({"error": "连接中断，请重试。"}).encode() + b"\n"
                )

    def log_message(self, *args):
        pass

    def send(
        self, payload, status=200, mime="application/json; charset=utf-8", filename=None
    ):
        if not isinstance(payload, bytes):
            payload = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        if filename:
            self.send_header(
                "Content-Disposition", "attachment; filename*=UTF-8''" + quote(filename)
            )
        self.end_headers()
        # Pace loopback responses on Windows to avoid stalls in HTTP filters.
        chunk_size = 32768
        if os.name == "nt":
            for offset in range(0, len(payload), chunk_size):
                self.wfile.write(payload[offset : offset + chunk_size])
                time.sleep(0.005)
        else:
            self.wfile.write(payload)

    def original(self, f):
        with f.open("rb") as stream:
            self.send_response(200)
            mime = INLINE_TYPES.get(f.suffix.lower().lstrip("."))
            self.send_header("Content-Type", mime or "application/octet-stream")
            if mime == "text/html":
                self.send_header(
                    "Content-Security-Policy",
                    "sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'",
                )
            self.send_header("Content-Length", str(f.stat().st_size))
            self.send_header(
                "Content-Disposition",
                ("inline" if mime else "attachment")
                + "; filename*=UTF-8''"
                + quote(f.name),
            )
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            shutil.copyfileobj(stream, self.wfile)

    def route(self):
        host = "127.0.0.1:" + str(self.server.server_port)
        if (
            self.headers.get("Host") != host
            or self.headers.get("Origin", "http://" + host) != "http://" + host
        ):
            return self.send({"error": "仅限本机访问"}, 403)
        url = urlsplit(self.path)
        path = url.path
        q = {k: v[0] for k, v in parse_qs(url.query).items()}
        if self.command == "POST":
            if (
                path
                not in (
                    "/api/open",
                    "/api/save",
                    "/api/chat",
                    "/api/browser",
                    "/api/collection",
                )
                or self.headers.get_content_type() != "application/json"
            ):
                return self.send({}, 403)
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size < 12000000:
                raise ValueError("记录大小超出限制")
            data = json.loads(self.rfile.read(size))
            if path == "/api/open":
                return self.send(
                    open_document(int(data["id"]), data.get("sidebar") is True)
                )
            if path == "/api/collection":
                try:
                    return self.send(collection.action(data, SOURCE, STATE))
                except ValueError as exc:
                    return self.send({"error": str(exc)}, 400)
                except subprocess.TimeoutExpired:
                    return self.send({"error": "选择超时，请重试。"}, 408)
            if path == "/api/chat":
                return self.chat(data)
            if path == "/api/browser":
                page = quote(data.get("page", ""), safe="")
                market = (
                    "ALL"
                    if data.get("market") == "ALL"
                    else markets.validate(data.get("market"))
                )
                region = "?market=" + market if market else ""
                result = subprocess.run(
                    ["/usr/bin/open", "http://" + host + "/" + region + "#" + page],
                    timeout=8,
                    check=False,
                )
                if result.returncode:
                    return self.send({"error": "无法打开系统浏览器"}, 500)
                return self.send({"ok": True})
            return self.send(save(data))
        if path == "/":
            return self.send(
                (ROOT / "dist/index.html").read_bytes(), mime="text/html; charset=utf-8"
            )
        if path == "/app.js":
            return self.send(
                (ROOT / "dist/app.js").read_bytes(),
                mime="text/javascript; charset=utf-8",
            )
        if path == "/favicon.ico":
            return self.send(b"", 204)
        if path == "/api/health":
            return self.send({"app": "meddevice-workbench"})
        if self.headers.get("Sec-Fetch-Site") == "cross-site":
            return self.send({}, 403)
        if path == "/api/collection":
            return self.send(collection.status())
        if path == "/api/standards":
            with gzip.open(ROOT / "knowledge/device-standards.json.gz", "rb") as file:
                return self.send(file.read())
        if path == "/api/standard-notices":
            with collection.connection() as db:
                rows = nidc.notices(db)
            return self.send(rows)
        if path == "/api/pharmacopoeia":
            try:
                return self.send(pharmacopoeia.browse(q))
            except FileNotFoundError:
                folder = pharmacopoeia.DIRECTORY
                return self.send({"error": f"请将 yd2025 插件的 data 目录内的文件复制到 {folder}"}, 404)
            except KeyError:
                return self.send({"error": "药典未收录该条目。"}, 404)
        if path == "/api/updates":
            return self.send(collection.updates(q.get("market", "NMPA")))
        if path == "/api/models":
            try:
                return self.send({"models": models()})
            except OSError:
                return self.send({"models": [], "error": "本机 Ollama 未连接"})
        if path == "/attachment":
            with contextlib.closing(sqlite3.connect(STATE)) as db:
                name, blob = db.execute(
                    "SELECT name,data FROM attachments WHERE id=?", (q["id"],)
                ).fetchone()
                return self.send(blob, mime="application/octet-stream", filename=name)
        if path == "/illustration":
            with collection.connection() as db:
                if collection.detached(db):
                    raise KeyError("来源已断开")
            return self.send(
                (DATA / "inspiration" / (str(int(q["id"])) + ".webp")).read_bytes(),
                mime="image/webp",
            )
        if path == "/api/state":
            return self.send(workspace_records())
        with contextlib.closing(connect()) as db:
            if path == "/api/overview":
                if q.get("split"):
                    return self.send(
                        {
                            region: overview(db, region)
                            for region in (*markets.REGIONS, "ALL")
                        }
                    )
                return self.send(overview(db, q.get("market")))
            if path == "/api/clinical-products":
                offset = max(0, int(q.get("offset", 0)))
                return self.send(
                    clinical.search(db, SOURCE, q.get("q", ""), offset, norm)
                )
            if path == "/api/clinical-paths":
                return self.send(
                    series(
                        db,
                        """SELECT id,name,ext FROM legacy
                    WHERE path LIKE '01-NMPA/%' AND name LIKE '%临床评价推荐路径%'
                    ORDER BY id""",
                    )
                )
            if path == "/api/search":
                return self.send(search(db, q))
            if path == "/api/cases":
                return self.send(cases(db, q))
            if path == "/api/case":
                doc, meta = db.execute(
                    "SELECT doc,meta FROM cases WHERE id=?", (int(q["id"]),)
                ).fetchone()
                return self.send(dict(json.loads(meta), doc=doc))
            if path == "/api/doc":
                return self.send(detail(db, int(q["id"]), q.get("market")))
            if path == "/original":
                return self.original(original_path(db, int(q["id"])))
            if path == "/markdown":
                r = detail(db, int(q["id"]))
                title = r["name"] if r["web"] else Path(r["name"]).stem
                if not r["md"]:
                    raise KeyError("暂无文字稿")
                file = editions.EXPORT / str(r["id"] // 1000) / (str(r["id"]) + ".md")
                if r["origin"] == "fixed" and file.is_file():
                    return self.send(
                        file.read_bytes(),
                        mime="text/markdown; charset=utf-8",
                        filename=title + ".md",
                    )
                body = collection.linked_markdown(r["md"], r.get("attachments", []))
                s = (
                    f"# {title}\n\n> 来源：{r['path']}  \n> {r['mode']}　{r['flag']}\n\n"
                    + body
                )
                return self.send(
                    s.encode(),
                    mime="text/markdown; charset=utf-8",
                    filename=title + ".md",
                )
            return self.send({"error": "页面不存在"}, 404)

    def handle_request(self):
        try:
            self.route()
        except (BrokenPipeError, ConnectionResetError):
            pass
        except FileExistsError as e:
            self.send({"error": str(e)}, 409)
        except (ValueError, KeyError, TypeError, IndexError):
            self.send({"error": "请求或记录无效"}, 400)
        except OSError:
            self.send({"error": "请确认原件目录已连接且文件可读。"}, 404)
        except sqlite3.Error as e:
            self.send({"error": "本地索引暂不可用：" + str(e)}, 500)

    do_GET = do_POST = handle_request


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=4386)
    args = parser.parse_args()
    editions.prepare()
    init_state()
    collection.init()
    if SOURCE and editions.progress()["total"]:
        threading.Thread(target=editions.supervise, daemon=True).start()
    threading.Thread(target=collection.schedule, daemon=True).start()
    LocalServer(("127.0.0.1", args.port), Handler).serve_forever()
