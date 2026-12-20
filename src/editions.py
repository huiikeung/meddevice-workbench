"""Read-only source snapshots and version-preserving fixed-library projection."""

import fcntl
import hashlib
import json
import os
import re
import sqlite3
import subprocess
import time
import unicodedata
from collections import defaultdict
from contextlib import closing
from pathlib import Path

from locations import DATA, ROOT

DB = DATA / "editions.sqlite"
EXPORT = DATA / "Markdown"
PAGES = re.compile(r"^## PDF 第 (\d+) 页\s*$", re.M)
ARTICLE = re.compile(
    r"^(第[一二三四五六七八九十百零〇0-9]+条(?:之[一二三四五六七八九十]+)?)(.*)"
)
SECTION = re.compile(r"^第[一二三四五六七八九十百零〇0-9]+[章节编]")


def normalize(text):
    return re.sub(r"[\W_]+", "", unicodedata.normalize("NFKC", text).lower())


def markdown(text, reg):
    output = []
    paragraph = ""

    def flush():
        nonlocal paragraph
        if paragraph:
            output.append(paragraph)
            paragraph = ""

    cover = False
    for line in text.splitlines():
        value = line.strip()
        if not value:
            flush()
            continue
        if re.fullmatch(r"[—-]+\s*\d+\s*[—-]+", value) or value in (
            "国家市场监督管理总局规章",
            "国家市场监督管理总局发布",
        ):
            continue
        if match := PAGES.fullmatch(value):
            flush()
            output.append(value)
            cover = match[1] == "1"
            continue
        if cover and len(value) <= 42 and not ARTICLE.match(value):
            flush()
        if SECTION.match(value) and len(value) < 70:
            flush()
            output.append("### " + value)
            continue
        if value.startswith("|"):
            flush()
            if output and output[-1].startswith("|"):
                output[-1] += "\n" + value
            else:
                output.append(value)
            continue
        if reg and ARTICLE.match(value):
            flush()
            value = (
                ARTICLE.sub(r"**\1**　\2", value)
                .replace("　 ", "　")
                .replace("　　", "　")
            )
        if re.match(
            r"^(?:[（(][一二三四五六七八九十0-9]+[）)]|[一二三四五六七八九十]+、|\d+(?:\.\d+)*[、. ]|[•●#>])",
            value,
        ):
            flush()
        if re.search(r"[。；：！？]$", paragraph) or re.search(r"\s{3,}", value):
            flush()
        if (
            paragraph
            and re.search("[A-Za-z0-9]$", paragraph)
            and re.match("[A-Za-z0-9]", value)
        ):
            paragraph += " "
        paragraph += value
    flush()
    return "\n\n".join(output)


def export(row, body):
    title = Path(row["name"]).stem
    dest = EXPORT / str(row["id"] // 1000)
    dest.mkdir(parents=True, exist_ok=True)
    file = dest / (str(row["id"]) + ".md")
    temp = file.with_suffix(".tmp")
    formatted = markdown(body, row["reg"])
    temp.write_text(
        f"# {title}\n\n> 来源：{row['path']}  \n> {row['mode']}　{row['flag']}\n\n"
        + formatted,
        encoding="utf8",
    )
    temp.replace(file)


def connect():
    db = sqlite3.connect(DB, timeout=20, uri=True)
    db.row_factory = sqlite3.Row
    return db


def init(db):
    db.executescript("""PRAGMA main.journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS aliases(id INTEGER PRIMARY KEY,canonical INTEGER);
    CREATE INDEX IF NOT EXISTS canonical_idx ON aliases(canonical);
    CREATE TABLE IF NOT EXISTS body(id INTEGER PRIMARY KEY,md TEXT);
    CREATE VIRTUAL TABLE IF NOT EXISTS ft USING fts5(words,tokenize='trigram');
    CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY,state TEXT DEFAULT '等待中',page INTEGER DEFAULT 0,total INTEGER DEFAULT 0,error TEXT DEFAULT '',priority INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS control(id INTEGER PRIMARY KEY,active INTEGER DEFAULT 1,rev INTEGER DEFAULT 0,error TEXT DEFAULT '');
    INSERT OR IGNORE INTO control(id) VALUES(1);
    CREATE TABLE IF NOT EXISTS editions(id INTEGER PRIMARY KEY,version TEXT, url TEXT, label TEXT, publisher TEXT, date TEXT);
    CREATE TABLE IF NOT EXISTS fixed AS SELECT *,'' AS web,0 AS copies FROM original.docs WHERE 0;
    CREATE UNIQUE INDEX IF NOT EXISTS fixed_id ON fixed(id);
    CREATE INDEX IF NOT EXISTS fixed_code ON fixed(code);
    CREATE TABLE IF NOT EXISTS citations(doc INTEGER,cas INTEGER,page INTEGER,version TEXT,PRIMARY KEY(doc,cas));
    CREATE INDEX IF NOT EXISTS cas_idx ON citations(cas);""")


def prepare():
    # New installations have only the public directory and user-selected folders.
    # Initialize empty compatibility tables for the optional offline report library.
    DATA.mkdir(mode=0o700, parents=True, exist_ok=True)
    library = DATA / "library.sqlite"
    with closing(sqlite3.connect(library, timeout=20)) as db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS docs(id INTEGER PRIMARY KEY,path TEXT,name TEXT,
                kind TEXT,source TEXT,ext TEXT,stage TEXT,size INTEGER,code TEXT,year TEXT,
                flag TEXT,mode TEXT,meta TEXT,terms TEXT,links INTEGER,reg INTEGER,review INTEGER,sha TEXT);
            CREATE TABLE IF NOT EXISTS body(id INTEGER PRIMARY KEY,md TEXT);
            CREATE TABLE IF NOT EXISTS cases(id INTEGER PRIMARY KEY,doc INTEGER,name TEXT,
                ids TEXT,applicant TEXT,grade TEXT,kind TEXT,form TEXT,date TEXT,year TEXT,pages INTEGER,meta TEXT);
            CREATE VIRTUAL TABLE IF NOT EXISTS ft USING fts5(words,content='',tokenize='trigram',columnsize=0);
        """)
    with closing(connect()) as db, db:
        db.execute("ATTACH DATABASE ? AS original", (library.as_uri() + "?mode=ro",))
        init(db)
        db.execute("UPDATE control SET active=0 WHERE NOT EXISTS(SELECT 1 FROM jobs)")


def write_body(db, i, body):
    db.execute("INSERT OR REPLACE INTO body VALUES(?,?)", (i, body))
    db.execute("DELETE FROM ft WHERE rowid=?", (i,))
    db.execute("INSERT INTO ft(rowid,words) VALUES(?,?)", (i, normalize(body)))


def digest(data):
    return hashlib.sha256(data).hexdigest()


def build(cache):
    db = connect()
    db.execute(
        "ATTACH DATABASE ? AS original",
        ((DATA / "library.sqlite").as_uri() + "?mode=ro",),
    )
    init(db)
    if db.execute("SELECT 1 FROM fixed LIMIT 1").fetchone():
        raise RuntimeError("索引已经建立")
    docs = {r["id"]: dict(r) for r in db.execute("SELECT * FROM original.docs")}
    leaders = {i: i for i in docs}

    def leader(i):
        while leaders[i] != i:
            i = leaders[i]
        return i

    def link(a, b):
        leaders[leader(b)] = leader(a)

    hashes = {}
    for i, row in docs.items():
        if not row["size"] or row["mode"] == "临时文件":
            continue
        sha = row["sha"]
        if not sha and cache:
            path = cache / "office" / f"{i}.{row['ext']}"
            if path.exists() and path.stat().st_size == row["size"]:
                sha = digest(path.read_bytes())
        if sha:
            link(hashes.setdefault(sha, i), i)
    print("fingerprints", len(hashes), flush=True)
    texts = {}
    # Keep punctuation, numbers and version markers. A matching title alone never joins records.
    for i, md in db.execute("SELECT id,md FROM original.body"):
        row = docs[i]
        if row["review"] is not None or row["mode"] != "阅读稿" or len(md) < 450:
            continue
        text = re.sub(r"\s+", " ", PAGES.sub("", md)).strip()
        if len(text) < 450:
            continue
        title = normalize(Path(row["name"]).stem)
        key = (
            title,
            row["kind"],
            row["code"],
            row["year"],
            row["flag"],
            digest(text.encode()),
        )
        link(texts.setdefault(key, i), i)
    print("texts", len(texts), flush=True)
    official = {}
    for law in json.loads((DATA / "law_sources.json").read_text()):
        i = law["id"]
        official[i] = law
        if i == 900001:
            docs[i] = dict(
                docs[394],
                id=i,
                path=law["url"],
                name=law["title"],
                source="国家药监局",
                size=0,
                sha="",
                ext="html",
                stage="|0|1|2|3|4|5|6|7|8|9|11|",
                terms=normalize(law["title"]),
            )
            leaders[i] = i
        for alias in law["matches"]:
            if law["title"] not in docs[alias]["name"]:
                raise ValueError(alias)
            link(i, alias)
        if law.get("url"):
            db.execute(
                "INSERT INTO editions VALUES(?,?,?,?,?,?)",
                (
                    i,
                    law["version"],
                    law["url"],
                    law["title"],
                    law["publisher"],
                    law["date"],
                ),
            )
            write_body(db, i, law["md"])
    groups = defaultdict(list)
    for i in docs:
        groups[leader(i)].append(i)
    for members in groups.values():

        def score(i):
            r = docs[i]
            return (
                i in official,
                r["review"] is not None,
                r["mode"] == "阅读稿",
                r["mode"] in ("含 OCR", "前页 OCR"),
                r["links"],
                r["reg"],
                r["ext"] == "pdf",
                -i,
            )

        i = max(members, key=score)
        r = docs[i]
        stages = set()
        for j in members:
            db.execute("INSERT INTO aliases VALUES(?,?)", (j, i))
            stages.update(int(x) for x in docs[j]["stage"].split("|") if x)
        r["stage"] = "|" + "|".join(map(str, sorted(stages))) + "|"
        r["reg"] = max(docs[j]["reg"] for j in members)
        r["terms"] = " ".join(dict.fromkeys(docs[j]["terms"] for j in members))
        r["web"] = ""
        r["copies"] = len(members) - 1
        if i in official:
            law = official[i]
            r["web"] = law.get("url", "")
            if r["web"]:
                r["name"] = law["title"] + " · " + law["version"]
                r["terms"] += " " + normalize(r["name"])
                r["mode"] = "阅读稿"
                r["meta"] = json.dumps(
                    {
                        "版本": law["version"],
                        "发布机构": law["publisher"],
                        "日期": law["date"],
                    },
                    ensure_ascii=False,
                )
                r["kind"] = "法规相关资料"
                r["reg"] = 1
        db.execute(
            "INSERT INTO fixed VALUES(" + ",".join("?" for _ in r) + ")",
            list(r.values()),
        )
        if (
            r["ext"] == "pdf"
            and not r["web"]
            and r["size"]
            and r["mode"] in ("仅原件", "前页 OCR", "读取失败")
        ):
            db.execute(
                "INSERT INTO jobs(id,priority) VALUES(?,?)",
                (
                    i,
                    2
                    if r["kind"] == "法规相关资料" and r["size"] < 500000
                    else int(r["reg"]),
                ),
            )
    db.execute(
        "INSERT OR IGNORE INTO citations SELECT a.canonical,r.cas,r.page,r.version FROM original.refs r JOIN aliases a ON a.id=r.doc ORDER BY r.page"
    )
    db.execute(
        "UPDATE fixed SET links=(SELECT count(*) FROM citations WHERE doc=fixed.id)"
    )
    db.commit()
    print(
        "fixed",
        len(groups),
        "ocr",
        db.execute("SELECT count(*) FROM jobs").fetchone()[0],
        flush=True,
    )
    db.close()


def export_all():
    db = connect()
    db.execute(
        "ATTACH DATABASE ? AS original",
        ((DATA / "library.sqlite").as_uri() + "?mode=ro",),
    )
    rows = list(
        db.execute(
            "SELECT id,name,reg,path,mode,flag,web FROM fixed WHERE ext='pdf' OR web<>''"
        )
    )
    n = 0
    for row in rows:
        target = EXPORT / str(row["id"] // 1000) / (str(row["id"]) + ".md")
        if target.exists():
            continue
        body = (
            db.execute("SELECT md FROM body WHERE id=?", (row["id"],)).fetchone()
            or db.execute(
                "SELECT md FROM original.body WHERE id=?", (row["id"],)
            ).fetchone()
        )
        if not body:
            continue
        record = dict(row)
        if row["web"]:
            record["path"] = row["web"]
        export(record, body[0])
        n += 1
        if n % 2000 == 0:
            print(n, flush=True)
    print("exported", n, flush=True)
    db.close()


def resolve(db, i):
    row = db.execute(
        "SELECT canonical FROM curated.aliases WHERE id=?", (i,)
    ).fetchone()
    return row[0] if row else i


def reconcile():
    # Confirmed local copies of the same numbered edition, including saved web pages.
    groups = {
        363: [10870],
        364: [10877],
        369: [10879],
        372: [10881],
        397: [10882],
        377: [10884],
        436: [378, 649, 881, 895, 10874],
        384: [390, 711, 882, 10875],
        389: [880, 7711, 10873],
        376: [391, 883, 7714],
        383: [388, 726, 877, 7709, 38091],
    }
    with closing(connect()) as db, db:
        for target, aliases in groups.items():
            for alias in aliases:
                row = db.execute("SELECT * FROM fixed WHERE id=?", (alias,)).fetchone()
                if not row:
                    continue
                stages = db.execute(
                    "SELECT stage FROM fixed WHERE id=?", (target,)
                ).fetchone()[0]
                merged = (
                    "|"
                    + "|".join(
                        sorted(
                            set(filter(None, (stages + row["stage"]).split("|"))),
                            key=int,
                        )
                    )
                    + "|"
                )
                db.execute(
                    "UPDATE aliases SET canonical=? WHERE canonical=?", (target, alias)
                )
                db.execute(
                    "INSERT OR IGNORE INTO citations SELECT ?,cas,page,version FROM citations WHERE doc=?",
                    (target, alias),
                )
                db.execute("DELETE FROM citations WHERE doc=?", (alias,))
                db.execute(
                    "UPDATE fixed SET copies=copies+?,stage=?,terms=terms||? ,links=(SELECT count(*) FROM citations WHERE doc=?) WHERE id=?",
                    (1 + row["copies"], merged, " " + row["terms"], target, target),
                )
                db.execute("DELETE FROM fixed WHERE id=?", (alias,))
        db.execute(
            "UPDATE fixed SET name='医疗器械监督管理条例 · 2014年修订文本.docx',flag='历史版本' WHERE id=661"
        )
        db.execute("UPDATE fixed SET flag='历史版本' WHERE id=394")
        db.execute(
            "UPDATE fixed SET mode='网页存档异常',flag='网页正文不可用' WHERE id IN (10872,10876,10880,10883)"
        )
        db.execute("UPDATE fixed SET stage='|6|7|8|11|' WHERE id=369")


def progress():
    with closing(connect()) as db:
        info = dict(db.execute("SELECT * FROM control").fetchone())
        counts = dict(db.execute("SELECT state,count(*) FROM jobs GROUP BY state"))
        info["total"] = sum(counts.values())
        info["done"] = counts.get("完成", 0) + counts.get("待核对", 0)
        info["review"] = counts.get("待核对", 0)
        info["failed"] = counts.get("失败", 0)
        row = db.execute(
            "SELECT f.name,j.page,j.total FROM jobs j JOIN fixed f USING(id) WHERE j.state='识别中' LIMIT 1"
        ).fetchone()
        info["current"] = dict(row) if row else None
        return info


def control(operation, i):
    with closing(connect()) as db, db:
        if operation == "retry":
            db.execute("UPDATE jobs SET state='等待中',error='' WHERE state='失败'")
        elif operation == "prioritize":
            db.execute(
                "UPDATE jobs SET priority=(SELECT max(priority)+1 FROM jobs),state='等待中' WHERE id=? AND state IN ('等待中','失败')",
                (int(i),),
            )
        elif operation not in ("pause", "resume"):
            raise ValueError("未知任务")
        db.execute("UPDATE control SET active=?,error=''", (operation != "pause",))


def supervise():
    runtime = Path.home() / ".local/bin/python3.11"
    modules = "/Applications/oMLX.app/Contents/Resources/Python/framework-mlx-base/lib/python3.11/site-packages"
    env = dict(os.environ, HF_HUB_OFFLINE="1", PYTHONPATH=modules)
    while True:
        state = progress()
        if state["active"] and state["total"] > state["done"] + state["failed"]:
            try:
                with (DATA / "ocr.lock").open("a") as lock:
                    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                with (DATA / "ocr.log").open("a") as log:
                    result = subprocess.run(
                        [str(runtime), str(ROOT / "src/pdf_worker.py")],
                        env=env,
                        stdout=log,
                        stderr=log,
                        stdin=subprocess.DEVNULL,
                    )
                    if result.returncode and progress()["active"]:
                        raise OSError("解析进程退出，请检查 data/ocr.log")
            except BlockingIOError:
                pass
            except OSError as exc:
                with closing(connect()) as db, db:
                    db.execute("UPDATE control SET active=0,error=?", (str(exc),))
        time.sleep(4)


if __name__ == "__main__":
    import sys

    if len(sys.argv) > 1:
        build(Path(sys.argv[1]))
        reconcile()
    export_all()
