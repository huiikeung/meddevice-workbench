"""Writable catalogue for the user's folders and official device publications."""

import datetime
import gzip
import hashlib
import html
import json
import logging
import os
import re
import sqlite3
import subprocess
import sys
import threading
import time
import unicodedata
from contextlib import closing, contextmanager
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

import archives
import editions
import markets
import nidc
import regulators
from documents import (
    FORMATS,
    KINDS,
    REG_KINDS,
    HtmlText,
    classify,
    extract,
    html_text,
    official_stages,
    table,
)
from file_lock import lock_exclusive
from locations import CATALOG, DATA, ROOT, SOURCE, STATE

FOLDER_KINDS = {"personal": "个人资料", "enterprise": "企业资料"}
SOURCES = {
    "法规文件": "https://www.nmpa.gov.cn/ylqx/ylqxfgwj/index.html",
    "公告通告": "https://www.nmpa.gov.cn/ylqx/ylqxggtg/index.html",
    "行业标准公告": "https://www.nmpa.gov.cn/xxgk/ggtg/ylqxggtg/ylqxhybzhgg/index.html",
    "政策解读": "https://www.nmpa.gov.cn/ylqx/ylqxzhcjd/index.html",
    "监管工作": "https://www.nmpa.gov.cn/ylqx/ylqxjgdt/index.html",
}
DAILY_HOUR = 8
FIRST_ID = 1000000


def norm(s):
    return re.sub(r"[\W_]+", "", unicodedata.normalize("NFKC", s).lower())


def now():
    return datetime.datetime.now().isoformat(timespec="seconds")


@contextmanager
def connection():
    db = sqlite3.connect(CATALOG.resolve().as_uri(), uri=True, timeout=12)
    db.row_factory = sqlite3.Row
    try:
        with db:
            yield db
    finally:
        db.close()


def init():
    CATALOG.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with connection() as db:
        db.executescript("""PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS folders(id INTEGER PRIMARY KEY AUTOINCREMENT, path TEXT UNIQUE,checked TEXT DEFAULT '',note TEXT DEFAULT '',scope TEXT NOT NULL DEFAULT 'personal');
        CREATE TABLE IF NOT EXISTS directory_version(id INTEGER PRIMARY KEY, digest TEXT);
        CREATE TABLE IF NOT EXISTS legacy_state(id INTEGER PRIMARY KEY, detached INTEGER DEFAULT 0);
        INSERT OR IGNORE INTO legacy_state(id) VALUES(1);
        CREATE TABLE IF NOT EXISTS legacy_labels(id INTEGER PRIMARY KEY, kind TEXT, stage TEXT, market TEXT, reg INTEGER, manual INTEGER);
        CREATE TABLE IF NOT EXISTS entries(id INTEGER PRIMARY KEY AUTOINCREMENT,path TEXT UNIQUE,name TEXT,kind TEXT,source TEXT,ext TEXT,stage TEXT,size INTEGER,code TEXT,year TEXT,flag TEXT,mode TEXT,meta TEXT,terms TEXT,links INTEGER DEFAULT 0,reg INTEGER,review INTEGER,sha TEXT,origin TEXT,folder INTEGER,published TEXT,manual INTEGER DEFAULT 0);
        INSERT INTO sqlite_sequence(name,seq) SELECT 'entries',1000000 WHERE NOT EXISTS(SELECT 1 FROM sqlite_sequence WHERE name='entries');
        CREATE TABLE IF NOT EXISTS body(id INTEGER PRIMARY KEY,md TEXT);
        CREATE VIRTUAL TABLE IF NOT EXISTS ft USING fts5(words,tokenize='trigram');
        CREATE TABLE IF NOT EXISTS settings(id INTEGER PRIMARY KEY,enabled INTEGER DEFAULT 1,last REAL DEFAULT 0,checked TEXT DEFAULT '',note TEXT DEFAULT '',revision INTEGER DEFAULT 0);
        INSERT OR IGNORE INTO settings(id) VALUES(1);
        CREATE TABLE IF NOT EXISTS source_checks(label TEXT PRIMARY KEY,checked TEXT,status TEXT);
        CREATE INDEX IF NOT EXISTS folder_entries ON entries(folder);""")
        archives.init(db)
        db.execute("BEGIN IMMEDIATE")
        if "scope" not in {r["name"] for r in db.execute("PRAGMA table_info(folders)")}:
            db.execute(
                "ALTER TABLE folders ADD COLUMN scope TEXT NOT NULL DEFAULT 'personal'"
            )
        seed_directory(db)
        nidc.init(db, store)
        corrected = db.execute("""UPDATE entries SET source='国家药监局 · 行业标准公告',
            meta=json_set(meta,'$.栏目','行业标准公告') WHERE origin='official'
            AND path LIKE 'https://www.nmpa.gov.cn/%/ylqxhybzhgg/%'
            AND json_extract(meta,'$.栏目')<>'行业标准公告'""")
        if corrected.rowcount:
            changed(db)


def seed_directory(db):
    # Merge metadata by source URL. A downloaded article and its ID always win.
    payload = (ROOT / "knowledge/official.json.gz").read_bytes()
    digest = hashlib.sha256(payload).hexdigest()
    if db.execute(
        "SELECT 1 FROM directory_version WHERE id=1 AND digest=?", (digest,)
    ).fetchone():
        return
    known = set()
    for path, web, name, stages, doc in db.execute(
        "SELECT path,json_extract(meta,'$.原文链接'),name,stage,id FROM entries WHERE origin='official'"
    ).fetchall():
        known.update((path, web))
        merged = stage_string(
            {int(s) for s in stages.split("|") if s} | official_stages(name)
        )
        if merged != stages:
            db.execute("UPDATE entries SET stage=? WHERE id=?", (merged, doc))
            changed(db)
    if SOURCE and editions.DB.exists() and not detached(db):
        with closing(
            sqlite3.connect(editions.DB.as_uri() + "?mode=ro", uri=True)
        ) as fixed:
            known.update(
                r[0] for r in fixed.execute("SELECT web FROM fixed WHERE web<>''")
            )
    fields = {
        "market": "地区",
        "channel": "栏目",
        "number": "文号",
        "version": "版本截至",
        "status": "状态",
        "web": "原文链接",
    }
    for item in json.loads(gzip.decompress(payload)):
        path = item["path"]
        if path in known or item.get("web", path) in known:
            continue
        meta = {label: item[key] for key, label in fields.items() if item.get(key)}
        _, stages, code, year, flag = classify(item["name"], "")
        stages = [s for s in stages if s < 10] + [
            10 if item["kind"] == "标准与目录" else 11
        ]
        if item["channel"] in ("共性问题", "审评报告"):
            stages.append(6)
        if item["channel"] == "安全警示":
            stages.append(9)
        store(
            db,
            path,
            item["name"],
            item["source"],
            None,
            "directory",
            "",
            (item["kind"], stages, code, year, flag),
            published=item.get("published", ""),
            meta=meta,
        )
        if item.get("topic"):
            db.execute(
                "INSERT INTO regulatory_topics SELECT id,? FROM entries WHERE path=?",
                (item["topic"], path),
            )
    db.execute("INSERT OR REPLACE INTO directory_version VALUES(1,?)", (digest,))


def detached(db, prefix=""):
    return bool(
        db.execute(f"SELECT detached FROM {prefix}legacy_state WHERE id=1").fetchone()[
            0
        ]
    )


def attach(db):
    db.execute("ATTACH DATABASE ? AS extra", (CATALOG.resolve().as_uri() + "?mode=ro",))
    db.execute("ATTACH DATABASE ? AS curated", (editions.DB.as_uri() + "?mode=ro",))
    active = not detached(db, "extra.")
    index = markets.fixed_index() if active else {}
    db.create_function("fixed_region", 1, index.get, deterministic=True)
    db.create_function("file_region", 2, markets.classify, deterministic=True)
    db.execute(
        f"CREATE TEMP VIEW legacy AS SELECT * FROM curated.fixed WHERE {int(active)}"
    )
    db.execute(
        f"CREATE TEMP VIEW cases AS SELECT * FROM main.cases WHERE {int(active)}"
    )
    db.execute("""CREATE TEMP VIEW docs AS SELECT d.id,d.path,d.name,coalesce(l.kind,d.kind) kind,d.source,d.ext,
    coalesce(l.stage,d.stage) stage,d.size,d.code,d.year,d.flag,d.mode,d.meta,d.terms,d.links,coalesce(l.reg,d.reg) reg,
    d.review,d.sha,d.web,d.copies,'fixed' AS origin,NULL AS folder,'' AS published,coalesce(l.manual,0) AS manual,
    coalesce(l.market,fixed_region(d.id)) AS market FROM legacy d LEFT JOIN extra.legacy_labels l ON l.id=d.id
    UNION ALL SELECT id,path,name,kind,source,ext,stage,size,code,year,flag,mode,meta,terms,links,reg,review,sha,
    CASE WHEN origin='official' THEN coalesce(json_extract(meta,'$.原文链接'),path) ELSE '' END,0,origin,folder,published,manual,
    coalesce(json_extract(meta,'$.地区'), CASE WHEN origin='official' THEN 'NMPA' ELSE file_region(path,name) END)
    FROM extra.entries""")
    db.execute(
        f"CREATE TEMP VIEW refs AS SELECT * FROM curated.citations WHERE {int(active)}"
    )


def changed(db):
    db.execute("UPDATE settings SET revision=revision+1")


def stage_string(stages):
    return "|" + "|".join(map(str, sorted(set(stages)))) + "|"


def store(
    db,
    path,
    name,
    source,
    folder,
    stamp,
    md,
    info,
    size=0,
    published="",
    meta=None,
    mode=None,
):
    kind, stages, code, year, flag = info
    origin = "official"
    if folder:
        origin = db.execute(
            "SELECT scope FROM folders WHERE id=?", (folder,)
        ).fetchone()[0]
    else:
        stages = set(stages) | official_stages(name)
    ext = Path(name).suffix.lower()[1:] if folder else "html"
    mode = mode or ("阅读稿" if md else "仅原件" if folder else "官网原文")
    data = (
        path,
        name,
        kind,
        source,
        ext,
        stage_string(stages),
        size,
        code,
        year,
        flag,
        mode,
        json.dumps(meta or {}, ensure_ascii=False),
        norm((path if folder else name) + code + year),
        int(kind in REG_KINDS),
        stamp,
        origin,
        folder,
        published,
    )
    doc = db.execute(
        """INSERT INTO entries(path,name,kind,source,ext,stage,size,code,year,flag,mode,meta,terms,reg,sha,origin,folder,published)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(path) DO UPDATE SET name=excluded.name,size=excluded.size,year=excluded.year,code=excluded.code,
      flag=excluded.flag,source=excluded.source,mode=excluded.mode,
      meta=CASE WHEN manual AND folder IS NOT NULL THEN entries.meta ELSE excluded.meta END,
      terms=excluded.terms,sha=excluded.sha,published=excluded.published,
      kind=CASE WHEN manual THEN kind ELSE excluded.kind END,reg=CASE WHEN manual THEN reg ELSE excluded.reg END,stage=CASE WHEN manual THEN stage ELSE excluded.stage END RETURNING id""",
        data,
    ).fetchone()[0]
    db.execute("DELETE FROM ft WHERE rowid=?", (doc,))
    db.execute("INSERT OR REPLACE INTO body VALUES(?,?)", (doc, md))
    if md:
        db.execute("INSERT INTO ft(rowid,words) VALUES(?,?)", (doc, norm(md)))
    changed(db)


def clear_links(db, ids, workspace, *, legacy=False):
    """Remove only references to removed documents, retaining user-authored work."""
    if not workspace.is_file():
        return
    db.execute("ATTACH DATABASE ? AS work", (str(workspace),))

    def removed(doc):
        return isinstance(doc, int) and (doc < FIRST_ID if legacy else doc in ids)

    for key, raw in db.execute("SELECT id,payload FROM work.records").fetchall():
        item = json.loads(raw)
        if item["type"] == "bookmark" and removed(item.get("doc")):
            db.execute("DELETE FROM work.records WHERE id=?", (key,))
            continue
        if item["type"] == "idea" and removed((item.get("source") or {}).get("id")):
            item.update(source=None, photo=None)
        elif item["type"] == "project":
            refs = item.get("refs", [])
            files = item.get("files", [])
            if not any(removed(i) for i in refs) and not any(
                removed(f["id"]) for f in files
            ):
                continue
            item["refs"] = [i for i in refs if not removed(i)]
            item["files"] = [f for f in files if not removed(f["id"])]
        else:
            continue
        item["rev"] += 1
        db.execute(
            "UPDATE work.records SET rev=?,payload=? WHERE id=?",
            (item["rev"], json.dumps(item, ensure_ascii=False), key),
        )


def remove_documents(db, ids, workspace):
    if not ids:
        return
    clear_links(db, ids, workspace)
    params = [(i,) for i in ids]
    db.executemany("DELETE FROM ft WHERE rowid=?", params)
    db.executemany("DELETE FROM body WHERE id=?", params)
    db.executemany("DELETE FROM entries WHERE id=? AND folder IS NOT NULL", params)
    changed(db)


def delete_folder(folder, workspace):
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        if folder == "fixed":
            if not SOURCE or detached(db):
                return
            db.execute("ATTACH DATABASE ? AS curated", (str(editions.DB),))
            db.execute("UPDATE curated.control SET active=0")
            db.execute("UPDATE legacy_state SET detached=1")
            db.execute("DELETE FROM legacy_labels")
            clear_links(db, set(), workspace, legacy=True)
            # Refill public links that were supplied by the old offline snapshot.
            db.execute("DELETE FROM directory_version")
            seed_directory(db)
        else:
            folder = int(folder)
            ids = {
                r[0]
                for r in db.execute("SELECT id FROM entries WHERE folder=?", (folder,))
            }
            remove_documents(db, ids, workspace)
            db.execute("DELETE FROM folders WHERE id=?", (folder,))
        changed(db)


def register(path, fixed, scope="personal"):
    if scope not in FOLDER_KINDS:
        raise ValueError("请选择个人资料或企业资料")
    root = Path(path).expanduser().resolve(strict=True)
    if (
        not root.is_dir()
        or root in (Path("/"), Path.home())
        or not os.access(root, os.R_OK | os.X_OK)
    ):
        raise ValueError("请选择一个可读取的资料子目录。")
    with connection() as db:
        db.execute("BEGIN IMMEDIATE")
        for other in [
            *([fixed.resolve()] if fixed and not detached(db) else []),
            DATA.resolve(),
            *(Path(r[0]) for r in db.execute("SELECT path FROM folders")),
        ]:
            if (
                root.is_relative_to(other)
                or other.is_relative_to(root)
                or (other.exists() and root.samefile(other))
            ):
                raise ValueError("此目录与已有资料库重叠，请选择一个独立的资料文件夹。")
        key = db.execute(
            "INSERT INTO folders(path,scope) VALUES(?,?)", (str(root), scope)
        ).lastrowid
        changed(db)
    return key


def scan(folder):
    root = Path(folder["path"])
    key = folder["id"]
    errors = []
    skipped = 0
    with connection() as db:
        registered = db.execute(
            "SELECT scope FROM folders WHERE id=? AND path=?", (key, str(root))
        ).fetchone()
        if not registered:
            return
        label = FOLDER_KINDS[registered["scope"]]
        known = {
            r["path"]: r
            for r in db.execute(
                "SELECT id,path,sha,mode FROM entries WHERE folder=?", (key,)
            )
        }
        if not root.is_dir() or root.resolve() != root:
            raise OSError("目录未挂载")
        walk_errors = []
        for parent, dirs, files in os.walk(root, onerror=walk_errors.append):
            dirs[:] = [
                d
                for d in dirs
                if not d.startswith(".")
                and not (Path(parent) / d).is_symlink()
                and not d.endswith((".app", ".bundle", ".photoslibrary"))
            ]
            for name in files:
                if name.startswith((".", "~$")):
                    continue
                file = Path(parent) / name
                path = str(file)
                old = known.pop(path, None)
                if file.suffix.lower()[1:] not in FORMATS:
                    skipped += 1
                    continue
                try:
                    if (
                        file.is_symlink()
                        or not file.is_file()
                        or file.resolve() != file
                    ):
                        continue
                    stat = file.stat()
                    stamp = f"{stat.st_mtime_ns}/{stat.st_size}"
                    if old and old["sha"] == stamp and old["mode"] != "读取失败":
                        continue
                    mode = None
                    try:
                        md = extract(file)
                        if len(md) > 1500000:
                            md = ""
                            mode = "仅原件"
                    except Exception:
                        md = ""
                        mode = "读取失败"
                        errors.append(name)
                        if old and old["mode"] == "阅读稿":
                            continue
                    info = classify(str(file.relative_to(root.parent)), md)
                    region = markets.classify(
                        str(file.relative_to(root.parent)), name, excerpt=md[:300]
                    )
                    db.execute("BEGIN IMMEDIATE")
                    if not db.execute(
                        "SELECT 1 FROM folders WHERE id=?", (key,)
                    ).fetchone():
                        return
                    store(
                        db,
                        path,
                        name,
                        label + " · " + root.name,
                        key,
                        stamp,
                        md,
                        info,
                        stat.st_size,
                        meta={"地区": region},
                        mode=mode,
                    )
                    db.commit()
                except OSError:
                    errors.append(name)
        db.execute("BEGIN IMMEDIATE")
        if not walk_errors and root.is_dir():
            remove_documents(db, {old["id"] for old in known.values()}, STATE)
        errors.extend(walk_errors)
        note = []
        if skipped:
            note.append(f"跳过 {skipped} 份不支持的格式")
        if errors:
            note.append(f"{len(errors)} 处读取异常，已保留上次可用的阅读稿")
        db.execute(
            "UPDATE folders SET checked=?, note=? WHERE id=?",
            (now(), " · ".join(note), key),
        )


def scan_all(folder_id=None):
    with connection() as db:
        folders = db.execute(
            "SELECT * FROM folders WHERE ? IS NULL OR id=?", (folder_id, folder_id)
        ).fetchall()
    for folder in folders:
        try:
            scan(folder)
        except Exception:
            logging.exception("Folder scan failed")
            with connection() as db:
                db.execute(
                    "UPDATE folders SET note='目录暂不可用，请检查挂载和读取权限' WHERE id=?",
                    (folder["id"],),
                )


class LocalOnlyRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if urlsplit(newurl).netloc != urlsplit(req.full_url).netloc:
            raise ValueError("官网链接已改变")
        if urlsplit(newurl).scheme != "https":
            raise ValueError("官网链接协议已改变")
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def official_url(url):
    parsed = urlsplit(url)
    return parsed.scheme == "https" and parsed.netloc == "www.nmpa.gov.cn"


def fetch(url):
    for attempt in range(3):
        try:
            return fetch_once(url)
        except HTTPError as error:
            if error.code < 500 or attempt == 2:
                raise
            time.sleep(attempt + 1)
        except OSError:
            if attempt == 2:
                raise
            time.sleep(attempt + 1)


def fetch_once(url):
    if not (official_url(url) or nidc.source_url(url) or any(url == feed[2] for feed in regulators.FEEDS)):
        raise ValueError("来源不匹配")
    with build_opener(LocalOnlyRedirect()).open(
        Request(
            url, headers={"User-Agent": "MedicalDeviceDesk/1.4 (local document reader)"}
        ),
        timeout=10,
    ) as response:
        raw = response.read(4000001)
        if len(raw) > 4000000:
            raise ValueError("页面过大")
        return raw.decode("utf-8-sig")


def listings(url):
    data = fetch(url)
    return parse_listings(url, data)


def parse_listings(url, data, include_samr=False):
    entries = []
    for path, title, date in re.findall(
        r"""<a\s+href=["']([^"']+\.html)["'][^>]*>([^<>]+)</a>\s*<span>\s*\((\d{4}-\d\d-\d\d)\)""",
        data,
        re.I,
    ):
        link = urljoin(url, path)
        supported = official_url(link) or (
            include_samr and regulators.allowed(link, "www.samr.gov.cn")
        )
        if supported and urlsplit(link).path.endswith(".html"):
            entries.append((link, html.unescape(title.strip()), date))
    if not entries:
        raise ValueError("官网列表格式已变化")
    return entries[:25]


ATTACHMENT = re.compile(r"\.(?:docx?|xlsx?|pptx?|pdf|zip|rar|7z|ofd|wps|et|csv)$", re.I)


class OfficialAttachments(HtmlText):
    def __init__(self, base):
        super().__init__()
        self.base = base
        self.links = []
        self.anchor = None

    def handle_starttag(self, tag, attrs):
        super().handle_starttag(tag, attrs)
        if self.skip or tag != "a":
            return
        self.anchor = None
        href = dict(attrs).get("href") or ""
        if not href or "\\" in href:
            return
        url = urljoin(self.base, href.strip())
        if official_url(url) and ATTACHMENT.search(urlsplit(url).path):
            self.anchor = (len(self.out), url)

    def handle_endtag(self, tag):
        if tag == "a" and self.anchor:
            start, url = self.anchor
            label = "".join(self.out[start:]).strip()
            if label:
                self.links.append({"label": label, "url": url})
            self.anchor = None
        super().handle_endtag(tag)


def official_text(section):
    """Keep table columns and heading levels when converting official HTML."""
    blocks = []
    start = 0
    for block in re.finditer(
        r"<(table|h[2-5])\b[^>]*>(.*?)</\1>", section, re.I | re.S
    ):
        blocks.append(html_text(section[start : block.start()]))
        start = block.end()
        if block[1].lower() != "table":
            blocks.append("#" * int(block[1][1]) + " " + html_text(block[2]))
            continue
        caption = re.search(r"<caption\b[^>]*>(.*?)</caption>", block[2], re.I | re.S)
        if caption:
            blocks.append(html_text(caption[1]))
        rows = []
        for row in re.findall(r"<tr\b[^>]*>(.*?)</tr>", block[2], re.I | re.S):
            cells = re.findall(r"<t[hd]\b[^>]*>(.*?)</t[hd]>", row, re.I | re.S)
            rows.append([html_text(cell) for cell in cells])
        blocks.append(table(rows) or html_text(block[2]))
    blocks.append(html_text(section[start:]))
    return "\n\n".join(filter(None, blocks))


def parse_article(url, data):
    match = re.search(
        r'<meta name="ContentStart"[^>]*>(.*?)<meta name="ContentEnd"',
        data,
        re.S | re.I,
    )
    if not match:
        raise ValueError("官网未提供可解析正文")
    section = match[1]
    number = re.search(r'<h3 class="two-title">([^<]*)</h3>', data)
    meta = {"文号": html_text(number[1])} if number and number[1].strip() else {}
    body = official_text(section)
    parser = OfficialAttachments(url)
    parser.feed(section)
    parser.close()
    meta["attachments"] = parser.links
    if len(body) < 15:
        raise ValueError("正文为空")
    return body, meta


def article(url):
    return parse_article(url, fetch(url))


def linked_markdown(text, links):
    result = []
    start = 0
    for link in links:
        label, url = link["label"], link["url"]
        index = text.find(label, start)
        if index < 0 or not official_url(url):
            continue
        result.append(text[start:index])
        escaped = re.sub(r"([\\\[\]])", r"\\\1", label)
        result.append(f"[{escaped}](<{url}>)")
        start = index + len(label)
    return "".join(result) + text[start:]


def store_overseas(db, source, market, rows, seen):
    added = 0
    for link, name, date, channel, meta in rows:
        if link in seen or date > datetime.date.today():
            continue
        seen.add(link)
        old = db.execute(
            "SELECT name,published,meta FROM entries WHERE path=?", (link,)
        ).fetchone()
        published = date.isoformat()
        if old and (
            old["published"] > published
            or channel == "联邦公报"
            or json.loads(old["meta"]).get("状态")
        ):
            continue
        meta.update(
            {
                "地区": market,
                "栏目": channel,
                "发布日期": published,
                "发布机构": "美国 FDA" if market == "FDA" else "欧盟委员会",
            }
        )
        if old and old["name"] == name and json.loads(old["meta"]) == meta:
            continue
        kind = {
            "指导原则": "指导原则与指南",
            "行业标准": "标准与目录",
            "监管工作": "解读与参考",
        }.get(channel, "法规相关资料")
        stages = {"安全警示": [9, 11], "行业标准": [10]}.get(channel, [11])
        flag = "草案" if channel == "法规草案" else ""
        store(
            db,
            link,
            name,
            source,
            None,
            now(),
            "",
            (kind, stages, "", "", flag),
            published=published,
            meta=meta,
        )
        if not old:
            added += 1
    return added


def overseas_updates(checked):
    added = 0
    seen = set()
    for source, market, url, parse in regulators.FEEDS:
        try:
            rows = list(parse(fetch(url)))
            if not rows:
                raise ValueError("未获取到有效的官方动态")
        except Exception:
            logging.exception("更新失败 %s", source)
            checked[source] = "暂不可用"
            continue
        checked[source] = "已检查"
        with connection() as db:
            added += store_overseas(db, source, market, rows, seen)
    return added


def refresh():
    failed = []
    partial = 0
    checked = {}
    added = overseas_updates(checked)
    added += nidc.refresh(sys.modules[__name__], checked)
    failed.extend(label for label, status in checked.items() if status != "已检查")
    seen = set()
    for label, url in SOURCES.items():
        try:
            entries = listings(url)
            checked[label] = "已检查"
        except Exception:
            checked[label] = "暂不可用"
            if label == "行业标准公告" and checked.get("公告通告") == "已检查":
                checked[label] = "暂不可用，已通过公告通告补查"
            failed.append(label)
            continue
        for index, (link, name, date) in enumerate(entries):
            if link in seen:
                continue
            seen.add(link)
            channel = "行业标准公告" if "/ylqxhybzhgg/" in link else label
            with connection() as db:
                old = db.execute(
                    "SELECT name,published,mode,meta FROM entries WHERE path=?", (link,)
                ).fetchone()
            if (
                old
                and old["name"] == name
                and old["published"] == date
                and old["mode"] == "阅读稿"
                and "attachments" in json.loads(old["meta"])
                and index > 1
            ):
                continue
            time.sleep(0.45)
            try:
                md, meta = article(link)
            except Exception:
                if old:
                    if old["mode"] != "阅读稿":
                        partial += 1
                    continue
                partial += 1
                md = ""
                meta = {}
            kind, stages, code, year, flag = classify(name, "")
            if channel == "行业标准公告":
                kind = "标准与目录"
            elif channel in ("政策解读", "监管工作"):
                kind = "解读与参考"
            elif kind != "指导原则与指南":
                kind = "法规相关资料"
            stages = [i for i in stages if i < 10] + [
                10 if kind == "标准与目录" else 11
            ]
            meta.update(
                {"发布机构": "国家药品监督管理局", "发布日期": date, "栏目": channel}
            )
            with connection() as db:
                store(
                    db,
                    link,
                    name,
                    "国家药监局 · " + channel,
                    None,
                    now(),
                    md,
                    (kind, stages, code, year, flag),
                    published=date,
                    meta=meta,
                )
            if not old:
                added += 1
    note = [f"新增 {added} 份"]
    if failed:
        note.append("、".join(failed) + "暂不可用")
    if partial:
        note.append(f"NMPA 有 {partial} 份正文暂请查看官网")
    with connection() as db:
        stamp = now()
        db.executemany(
            "INSERT OR REPLACE INTO source_checks VALUES(?,?,?)",
            [(label, stamp, status) for label, status in checked.items()],
        )
        db.execute(
            "UPDATE settings SET checked=?,last=?,note=?",
            (stamp, time.time(), " · ".join(note)),
        )


locks = {"folders": threading.Lock(), "official": threading.Lock()}


def due():
    with connection() as db:
        state = db.execute("SELECT enabled,last FROM settings").fetchone()
    today = datetime.datetime.now()
    scheduled = today.replace(hour=DAILY_HOUR, minute=0, second=0, microsecond=0)
    if today < scheduled:
        scheduled -= datetime.timedelta(days=1)
    return state["enabled"] and state["last"] < scheduled.timestamp()


@contextmanager
def update_lock():
    # The desktop server and the user's daily launch agent share one catalogue.
    with CATALOG.with_suffix(".refresh.lock").open("a") as lock:
        try:
            lock_exclusive(lock)
        except BlockingIOError:
            yield False
        else:
            yield True


def update_official(automatic=False):
    with update_lock() as acquired:
        if not acquired or (automatic and not due()):
            return
        try:
            refresh()
            archives.sync_laws(sys.modules[__name__])
            archives.sync_cmde(sys.modules[__name__])
            archives.sync_global(sys.modules[__name__])
            if automatic:
                archives.sync_china(sys.modules[__name__])
        except Exception:
            with connection() as db:
                db.execute(
                    "UPDATE settings SET last=?,note='更新中断，请重试'",
                    (time.time(),),
                )
            raise


def run(job, automatic=False, folder_id=None):
    if not locks[job].acquire(blocking=False):
        return

    def worker():
        try:
            if job == "folders":
                scan_all(folder_id)
            else:
                update_official(automatic)
        except Exception:
            logging.exception("Sync failed")
        finally:
            locks[job].release()

    threading.Thread(target=worker, daemon=True).start()


def schedule():
    while True:
        try:
            if due():
                run("official", automatic=True)
            with connection() as db:
                if db.execute("SELECT 1 FROM folders LIMIT 1").fetchone():
                    run("folders")
        except sqlite3.Error:
            logging.exception("Sync schedule")
        time.sleep(60)


def merge_china_editions(records):
    # SAMR and NMPA may list the same order with different publication dates.
    unique = {}
    for item in records:
        key = item["web"]
        if item.get("topic") == "部门规章":
            title = item["name"].split(" · ")[0]
            title = re.sub(r"（[^（）]*令第\s*\d+号）$", "", title).strip("《》")
            key = (item["published"][:4], norm(title))
        old = unique.get(key)
        if not old:
            unique[key] = item
            continue
        primary = item if "www.samr.gov.cn/" in item["web"] else old
        primary["number"] = old.get("number") or item.get("number")
        unique[key] = primary
    return sorted(unique.values(), key=lambda row: row["published"], reverse=True)


def updates(market="NMPA"):
    if market not in ("NMPA", "FDA", "EU"):
        raise ValueError("未知法规地区")
    with connection() as db:
        rows = db.execute(
            """
            SELECT e.id,e.name,coalesce(json_extract(e.meta,'$.原文链接'),e.path) AS web,
                   e.published,e.kind,e.mode,e.source,
                   coalesce(json_extract(e.meta,'$.地区'),'NMPA') AS market,
                   json_extract(e.meta,'$.栏目') AS channel,
                   json_extract(e.meta,'$.文号') AS number,
                   json_extract(e.meta,'$.版本截至') AS version,
                   json_extract(e.meta,'$.状态') AS status,
                   json_extract(e.meta,'$.索引来源') AS indexedFrom,
                   t.topic,
                   json_array_length(e.meta,'$.attachments') AS attachments,
                   substr(coalesce(json_extract(e.meta,'$.原文摘要'),b.md),1,400) AS excerpt
            FROM entries e LEFT JOIN body b USING(id)
            LEFT JOIN regulatory_topics t ON t.id=e.id
            WHERE e.origin='official' AND coalesce(json_extract(e.meta,'$.地区'),'NMPA')=?
            ORDER BY e.published DESC,(t.topic IS NOT NULL) DESC,(e.mode='阅读稿') DESC,e.id DESC
        """,
            (market,),
        )
        result = []
        seen = set()
        for row in rows:
            item = dict(row)
            if market == "NMPA":
                if item["topic"]:
                    item["channel"] = "法规文件"
                elif "/ylqxbmgzh/" in item["web"]:
                    item["topic"] = "部门规章"
                elif "/ylqxflxzhfg/" in item["web"]:
                    item["topic"] = "法规"
                key = (
                    item["published"],
                    item["name"],
                    item["channel"] if item["source"].startswith("器审中心") else "",
                )
                if key in seen:
                    continue
                seen.add(key)
            lines = (item["excerpt"] or "").splitlines()
            paragraph = next(
                (
                    s.strip()
                    for s in lines
                    if len(s.strip()) > 12
                    and not s.endswith(("：", ":"))
                    and s.strip() != item["name"]
                ),
                "",
            )
            item["excerpt"] = paragraph[:110] + ("…" if len(paragraph) > 110 else "")
            result.append(item)
        if market == "NMPA":
            if detached(db):
                return nidc.annotate(db, merge_china_editions(result))
            db.execute(
                "ATTACH DATABASE ? AS curated", (editions.DB.as_uri() + "?mode=ro",)
            )
            for row in db.execute("""SELECT f.id,f.name,f.web,f.source,f.kind,f.mode,e.date AS published,
                'NMPA' AS market,'法规文件' AS channel,e.version AS number
                FROM curated.fixed f JOIN curated.editions e USING(id) WHERE f.web<>''"""):
                topic = "法规" if "监督管理条例" in row["name"] else "部门规章"
                result.append(dict(row, topic=topic))
            return nidc.annotate(db, merge_china_editions(result))
        return result


def status():
    scanning = locks["folders"].locked()
    with connection() as db:
        db.execute("BEGIN")
        db.create_function("file_region", 2, markets.classify, deterministic=True)
        result = dict(db.execute("SELECT * FROM settings").fetchone())
        result["folders"] = [
            dict(r)
            for r in db.execute(
                """SELECT f.*,count(e.id) total,count(CASE WHEN e.mode='阅读稿' THEN 1 END) readable,
                count(CASE WHEN e.manual=0 AND json_extract(e.meta,'$.ai') IS NULL THEN 1 END) pending
                FROM folders f LEFT JOIN entries e ON e.folder=f.id GROUP BY f.id ORDER BY f.id DESC"""
            )
        ]
        result["counts"] = dict(
            db.execute("SELECT origin,count(*) FROM entries GROUP BY origin")
        )
        result["public"] = dict(
            db.execute(
                "SELECT coalesce(json_extract(meta,'$.地区'),'NMPA'),count(*) FROM entries WHERE origin='official' GROUP BY 1"
            )
        )
        regions = {}
        for folder, region, n in db.execute(
            "SELECT folder,coalesce(json_extract(meta,'$.地区'), file_region(path,name)), count(*) FROM entries WHERE folder IS NOT NULL GROUP BY 1,2"
        ):
            regions.setdefault(folder, {})[region] = n
        for folder in result["folders"]:
            folder["regions"] = regions.get(folder["id"], {})
        result["detached"] = detached(db)
        result["legacyPath"] = str(SOURCE) if SOURCE and not result["detached"] else ""
        if result["legacyPath"]:
            db.execute(
                "ATTACH DATABASE ? AS curated", (editions.DB.as_uri() + "?mode=ro",)
            )
            result["legacyPending"] = db.execute(
                "SELECT count(*) FROM curated.fixed WHERE web='' AND review IS NULL AND mode<>'网页存档异常' AND id NOT IN (SELECT id FROM legacy_labels)"
            ).fetchone()[0]
        result["dataPath"] = str(DATA)
        result["sources"] = SOURCES | regulators.SOURCES | {
            "中检院 · " + label: url for label, url in nidc.SOURCES.items()
        }
        result["chinaLaws"] = archives.CHINA_LAWS
        result["cmde"] = archives.CMDE
        result["kinds"] = KINDS
        result["scanning"] = scanning or locks["folders"].locked()
        with update_lock() as free:
            result["updating"] = not free or locks["official"].locked()
        result["checks"] = dict(db.execute("SELECT label,status FROM source_checks"))
        result["archives"] = [
            dict(row)
            for row in db.execute("SELECT * FROM archive_status ORDER BY label")
        ]
        result["dailyHour"] = DAILY_HOUR
        result["today"] = datetime.date.today().isoformat()
        result["pdf"] = (
            {"rev": 0, "total": 0} if result["detached"] else editions.progress()
        )
        result["catalogRevision"] = result["revision"]
        result["revision"] = str(result["revision"]) + "-" + str(result["pdf"]["rev"])
    return result


def classification_batch(folder, after):
    # Read the excerpt only when a user explicitly starts AI classification.
    with connection() as db:
        if folder == "fixed":
            if detached(db) or not SOURCE:
                raise ValueError("存量知库已断开")
            db.execute(
                "ATTACH DATABASE ? AS curated", (editions.DB.as_uri() + "?mode=ro",)
            )
            db.execute(
                "ATTACH DATABASE ? AS original",
                ((DATA / "library.sqlite").as_uri() + "?mode=ro",),
            )
            rows = db.execute(
                """SELECT f.id,f.name,f.mode stamp,substr(coalesce(b.md,o.md,''),1,600) excerpt
                FROM curated.fixed f LEFT JOIN curated.body b USING(id) LEFT JOIN original.body o USING(id)
                WHERE f.id>? AND f.web='' AND f.review IS NULL AND f.mode<>'网页存档异常'
                AND f.id NOT IN (SELECT id FROM legacy_labels) ORDER BY f.id LIMIT 6""",
                (after,),
            )
        else:
            if not db.execute(
                "SELECT 1 FROM folders WHERE id=?", (int(folder),)
            ).fetchone():
                raise ValueError("知识库已删除")
            rows = db.execute(
                """SELECT e.id,e.name,e.sha stamp,substr(coalesce(b.md,''),1,600) excerpt
                FROM entries e LEFT JOIN body b USING(id) WHERE folder=? AND manual=0 AND e.id>?
                AND json_extract(meta,'$.ai') IS NULL ORDER BY e.id LIMIT 6""",
                (int(folder), after),
            )
        return {"rows": [dict(r) for r in rows]}


def label_document(db, item, folder=None):
    ai = folder is not None
    doc = int(item["id"])
    kind = item["kind"]
    stages = item["stages"]
    market = markets.validate(item.get("market"))
    if (
        not isinstance(stages, list)
        or not all(type(i) is int and 0 <= i <= 9 for i in stages)
        or kind not in KINDS
        or (ai and not market)
    ):
        raise ValueError("请选择有效分类")
    reg = int(kind in REG_KINDS)
    if reg:
        stages = stages + [10 if kind == "标准与目录" else 11]
    stage = stage_string(stages or [13])
    if doc < FIRST_ID:
        if detached(db) or (ai and folder != "fixed"):
            return False
        if not ai:
            db.execute(
                "ATTACH DATABASE ? AS curated", (editions.DB.as_uri() + "?mode=ro",)
            )
        row = db.execute(
            "SELECT mode FROM curated.fixed WHERE id=? AND web='' AND review IS NULL",
            (doc,),
        ).fetchone()
        if not row or (ai and item["stamp"] != row[0]):
            return False
        insert = "INSERT OR IGNORE" if ai else "INSERT OR REPLACE"
        return db.execute(
            f"{insert} INTO legacy_labels VALUES (?,?,?,?,?,?)",
            (doc, kind, stage, market, reg, int(not ai)),
        ).rowcount
    if folder == "fixed":
        return False
    return db.execute(
        """UPDATE entries SET kind=?,stage=?,reg=?,manual=?,
        meta=json_set(meta,'$.地区',coalesce(?,json_extract(meta,'$.地区')),'$.ai',?)
        WHERE id=? AND folder IS NOT NULL AND (? IS NULL OR (folder=? AND sha=? AND manual=0 AND json_extract(meta,'$.ai') IS NULL))""",
        (
            kind,
            stage,
            reg,
            int(not ai),
            market,
            1 if ai else None,
            doc,
            folder,
            folder,
            item.get("stamp"),
        ),
    ).rowcount


def apply_labels(folder, labels):
    if not folder or not isinstance(labels, list) or not 1 <= len(labels) <= 6:
        raise ValueError("分类结果无效")
    with connection() as db:
        if folder == "fixed":
            db.execute(
                "ATTACH DATABASE ? AS curated", (editions.DB.as_uri() + "?mode=ro",)
            )
        db.execute("BEGIN IMMEDIATE")
        applied = sum(label_document(db, item, folder) for item in labels)
        if applied:
            changed(db)
        return {"applied": applied}


def choose_folder(scope):
    title = f"选择{FOLDER_KINDS[scope]}文件夹"
    if sys.platform == "win32":
        picker = Path(__file__).with_name("folder_picker.py")
        command = [sys.executable, "-I", "-X", "utf8", str(picker), title]
    elif sys.platform == "darwin":
        command = [
            "/usr/bin/osascript",
            "-e",
            f'POSIX path of (choose folder with prompt "{title}")',
        ]
    else:
        raise ValueError("请在对应资料区粘贴文件夹完整路径。")
    try:
        result = subprocess.run(
            command,
            capture_output=True,
            encoding="utf-8",
            timeout=300,
            creationflags=subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0,
        )
    except OSError as exc:
        raise ValueError("无法打开选择器，请粘贴文件夹路径。") from exc
    if result.returncode:
        if sys.platform == "darwin" and "-128" in result.stderr:
            return ""
        raise ValueError("无法打开选择器，请粘贴文件夹路径。")
    return result.stdout.rstrip("\r\n")


def action(data, fixed, workspace=STATE):
    op = data["action"]
    if op == "pdf":
        with connection() as db:
            db.execute("BEGIN IMMEDIATE")
            if detached(db):
                raise ValueError("存量知库已断开")
            editions.control(data["operation"], data.get("id"))
    elif op in ("choose", "add"):
        scope = data.get("scope", "personal")
        if scope not in FOLDER_KINDS:
            raise ValueError("请选择个人资料或企业资料")
        path = data.get("path", "").strip()
        if op == "choose":
            path = choose_folder(scope)
            if not path:
                return status()
        if not path or not Path(path).expanduser().is_absolute():
            raise ValueError("请填写文件夹的完整路径。")
        try:
            key = register(path, fixed, scope)
        except OSError:
            raise ValueError("找不到文件夹，请确认路径和读取权限。")
        run("folders", folder_id=key)
    elif op in locks:
        run(op, folder_id=int(data["id"]) if data.get("id") else None)
    elif op == "auto":
        with connection() as db:
            db.execute("UPDATE settings SET enabled=?", (int(bool(data["enabled"])),))
    elif op == "remove":
        delete_folder(data["id"], workspace)
    elif op == "ai-batch":
        return classification_batch(data["folder"], int(data.get("after", -1)))
    elif op == "ai-apply":
        return apply_labels(data["folder"], data["labels"])
    elif op == "classify":
        with connection() as db:
            db.execute("BEGIN IMMEDIATE")
            if not label_document(db, data):
                raise ValueError("文件已移出索引")
            changed(db)
    else:
        raise ValueError("未知操作")
    return status()
