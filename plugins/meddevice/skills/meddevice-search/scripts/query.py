"""只读检索本机工作台，返回 JSON 或包含来源的 Markdown。"""

import argparse
import json
import sys
from pathlib import Path

root = Path(__file__).resolve().parents[5]
sys.path.insert(0, str(root / "src"))
import server

stages = {
    "调研": "0,1,2",
    "研发": "3",
    "验证": "4",
    "临床": "5",
    "注册": "6",
    "生产质量": "7,8",
    "上市后": "9",
}
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("words", nargs="*")
parser.add_argument("--stage", choices=stages)
parser.add_argument("--origin", choices=['official','mine','enterprise'])
parser.add_argument("--reg", action="store_true")
parser.add_argument("--template", action="store_true")
parser.add_argument("--cases", action="store_true")
parser.add_argument("--full", action="store_true")
parser.add_argument("--read", type=int, metavar="DOC_ID")
parser.add_argument("--related", type=int, metavar="DOC_ID")
parser.add_argument("--offset", type=int, default=0)
parser.add_argument("--limit", type=int, default=8)
a = parser.parse_args()
db = server.connect()
if a.read is not None:
    d = server.detail(db, a.read)
    print(d['web'] or (server.SOURCE / d['path'] if d['origin']=='fixed' else d['path']), d['mode'], d['flag'])
    body = d["md"] or ""
    print("阅读稿字符数", len(body))
    start = max(a.offset, 0)
    print(body[start : start + 12000])
    sys.exit()
limit = min(100, max(1, a.limit))
query = {
    "q": " ".join(a.words),
    "full": a.full,
    "limit": limit,
    "stage": stages.get(a.stage),
    "reg": a.reg,
    'origin': a.origin,
}
if a.cases or a.related is not None:
    if a.related is not None:
        query["doc"] = a.related
    results = server.cases(db, query)
    result = {"total": len(results), "rows": results[:limit]}
else:
    if a.template:
        query["kind"] = "模板与样表"
    result = server.search(db, query)
for row in result["rows"]:
    doc = row.get("doc", row["id"])
    path,origin,web = db.execute("SELECT path,origin,web FROM docs WHERE id=?", (doc,)).fetchone()
    row['path'] = web or (str(server.SOURCE / path) if origin=='fixed' else path)
print(json.dumps(result, ensure_ascii=False, indent=2))
