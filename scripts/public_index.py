"""Build the distributable, metadata-only directory from regulator feeds."""

import gzip
import json
import sys
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))
import collection

HOSTS = {
    "NMPA": {"www.nmpa.gov.cn", "www.samr.gov.cn", "www.gov.cn", "www.cmde.org.cn"},
    "FDA": {"www.fda.gov", "www.ecfr.gov", "www.federalregister.gov"},
    "EU": {"eur-lex.europa.eu", "health.ec.europa.eu", "ec.europa.eu"},
}


def build():
    rows = {}
    with collection.connection() as db:
        public = {
            row["id"]: row["path"]
            for row in db.execute(
                "SELECT id,path FROM entries WHERE origin='official' AND folder IS NULL"
            )
        }
    for market, hosts in HOSTS.items():
        for item in collection.updates(market):
            if item["source"].startswith("中检院 · "):
                continue  # Distributed in knowledge/nidc.json.gz.
            link = item["web"]
            path = public.get(item["id"])
            if not path:
                # Only include the publicly published State Council Order from the older collection.
                if (
                    link
                    != "https://www.gov.cn/zhengce/content/2021-03/18/content_5593739.htm"
                ):
                    continue
                path = link
                item["source"] = "国家药监局 · 法规文件"
            for url in (path, link):
                parsed = urlsplit(url)
                if parsed.scheme != "https" or parsed.netloc not in hosts:
                    raise ValueError("Unexpected regulator URL")
            row = {
                key: item[key]
                for key in (
                    "name",
                    "market",
                    "source",
                    "kind",
                    "published",
                    "channel",
                    "topic",
                    "number",
                    "version",
                    "status",
                )
                if item.get(key)
            }
            row["path"] = path
            if link != path:
                row["web"] = link
            rows.setdefault(link, row)
    raw = json.dumps(
        list(rows.values()), ensure_ascii=False, separators=(",", ":")
    ).encode()
    if any(s in raw for s in (b"/Users/", b"file://", b"localhost", b"127.0.0.1")):
        raise ValueError("Local reference in public directory")
    (ROOT / "knowledge/official.json.gz").write_bytes(gzip.compress(raw, mtime=0))
    print(len(rows), "official URLs")


if __name__ == "__main__":
    build()
