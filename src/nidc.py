"""NIDC public information and device standardization indexes."""

import gzip
import hashlib
import html
import json
import logging
import re
import time
from urllib.parse import urljoin, urlsplit

from documents import classify
from locations import ROOT

BASE = "https://www.nidc.org.cn"
MANAGEMENT = "标准与分类管理"
SOURCES = {
    "法规政策": BASE + "/xxgk/zcfg/index.html",
    "公告通知": BASE + "/xxgk/ggtzh/index.html",
    MANAGEMENT: BASE + "/bshff/ylqxbzhgl/index.html",
}
CATEGORIES = {
    "qxgzzch": "工作之窗",
    "qxggtzh": "公告通知",
    "qxzqyj": "征求意见",
    "qxxxgk": "信息公开",
    "qxfgwj": "法规文件",
    "qxyjfkpt": "意见反馈平台",
    "qxbzhjdxgpx": "标准解读与宣贯培训",
    "flfg": "法规文件",
    "zcjd": "政策解读",
    "gonggao": "公告",
    "tongzhi": "通知",
    "cggg": "采购公告",
    "shwzhppfgg": "生物制品批签发公告",
    "pxtzh": "培训通知",
    "zhpxx": "招聘信息",
    "yjshpy": "研究生培养",
}


def source_url(url):
    return re.sub(r"/index_\d+\.html$", "/index.html", url) in SOURCES.values()


def parse(channel, page):
    section = re.search(r'<div class="list">(.*?)</ul>', page, re.S)
    if not section:
        raise ValueError("中检院列表缺失")
    rows = []
    for block in re.findall(r"<li>(.*?)</li>", section[1], re.S):
        link = re.search(r'''href=["'](.*?)["']''', block)
        title = re.search(r'''title=(["'])(.*?)\1\s*>''', block, re.S)
        date = re.search(r"\((\d{4}-\d{2}-\d{2})\)", block)
        if not link or not title or not date:
            raise ValueError("中检院列表格式已改变")
        url = urljoin(SOURCES[channel], html.unescape(link[1]).strip())
        parts = urlsplit(url)
        if parts.scheme not in ("http", "https") or not parts.hostname:
            raise ValueError("中检院原文链接无效")
        name = " ".join(html.unescape(title[2]).split())
        group = next((CATEGORIES[p] for p in parts.path.split("/") if p in CATEGORIES), "转载")
        if group == "转载" and parts.hostname == "www.nidc.org.cn":
            group = channel
        rows.append((channel, url, name, date[1], group))
    if not rows:
        raise ValueError("中检院列表为空")
    return rows


def init(db, store):
    db.execute("""CREATE TABLE IF NOT EXISTS nidc_items(
        channel TEXT, web TEXT, name TEXT, published TEXT, category TEXT,
        PRIMARY KEY(channel,web))""")
    payload = (ROOT / "knowledge/nidc.json.gz").read_bytes()
    digest = hashlib.sha256(payload).hexdigest()
    if db.execute("SELECT 1 FROM directory_version WHERE id=2 AND digest=?", (digest,)).fetchone():
        return
    save(db, json.loads(gzip.decompress(payload)), store, seed=True)
    db.execute("INSERT OR REPLACE INTO directory_version VALUES(2,?)", (digest,))


def save(db, rows, store, seed=False):
    added = 0
    modified = False
    for channel, web, name, date, category in rows:
        old = db.execute(
            "SELECT name,published,category FROM nidc_items WHERE channel=? AND web=?",
            (channel, web),
        ).fetchone()
        if old and (seed or tuple(old) == (name, date, category)):
            continue
        db.execute("INSERT OR REPLACE INTO nidc_items VALUES(?,?,?,?,?)",
                   (channel, web, name, date, category))
        modified = True
        if not old:
            added += 1
        if channel == MANAGEMENT:
            continue
        # Reuse the document ID and reading copy where NIDC links to another agency.
        doc = db.execute("SELECT source FROM entries WHERE path=?", (web,)).fetchone()
        if doc and not doc[0].startswith("中检院 · "):
            continue
        _, stages, code, year, flag = classify(name, "")
        kind = "解读与参考" if category == "政策解读" else "法规相关资料"
        store(db, web, name, "中检院 · " + channel, None, "nidc", "",
              (kind, [i for i in stages if i < 10] + [11], code, year, flag),
              published=date, meta={"栏目": channel, "发布日期": date, "收录机构": "中国药品检定研究院"})
    if modified:
        db.execute("UPDATE settings SET revision=revision+1")
    return added


def refresh(collection, checked):
    added = 0
    for channel, url in SOURCES.items():
        label = "中检院 · " + channel
        try:
            with collection.connection() as db:
                known = {r[0] for r in db.execute(
                    "SELECT web FROM nidc_items WHERE channel=?", (channel,))}
            rows = []
            page = url
            index = 0
            while True:
                data = collection.fetch(page)
                batch = parse(channel, data)
                rows.extend(batch)
                # A whole known page bridges gaps after a long period offline.
                if all(item[1] in known for item in batch):
                    break
                next_page = re.search(r'href\s*=\s*"(index_\d+\.html)"[^>]*>下一页</a>', data)
                if not next_page:
                    break
                index += 1
                if next_page[1] != f"index_{index}.html":
                    raise ValueError("中检院分页异常")
                page = urljoin(url, next_page[1])
                time.sleep(0.4)
            with collection.connection() as db:
                added += save(db, rows, collection.store)
            checked[label] = "已检查"
        except Exception:
            logging.exception("中检院栏目更新失败 %s", channel)
            checked[label] = "暂不可用"
    return added


def annotate(db, items):
    # Keep both section memberships when two agencies list the same publication.
    by_web = {row["web"]: row for row in items}
    by_title = {(row["published"], row["name"]): row for row in items}
    for channel, web, name, day, category in db.execute(
        "SELECT * FROM nidc_items WHERE channel<>?", (MANAGEMENT,)
    ):
        item = by_web.get(web) or by_title.get((day, name))
        if item:
            item.setdefault("nidc", {})[channel] = dict(
                name=name, published=day, web=web, category=category)
    return items


def notices(db):
    unique = {}
    for web, name, day, category in db.execute(
        """SELECT web,name,published,category FROM nidc_items WHERE channel=?
           ORDER BY published DESC,rowid""", (MANAGEMENT,)
    ):
        item = unique.setdefault((day, name), dict(web=web, name=name, published=day, categories=[]))
        if category not in item["categories"]:
            item["categories"].append(category)
    return list(unique.values())
