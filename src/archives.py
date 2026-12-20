"""Backfill official indexes and retain successful pages across daily checks."""

import datetime
import gzip
import json
import logging
import re
import time
from urllib.parse import urljoin
from urllib.request import Request, build_opener
from xml.etree import ElementTree

import regulators
from documents import classify, html_text, table

ECFR = "https://www.ecfr.gov/api/versioner/v1/"
ECFR_HOME = "https://www.ecfr.gov/current/title-21/chapter-I/subchapter-H"
CDRH_GUIDANCE = (
    "https://www.fda.gov/files/api/datatables/static/cdrh-guidance-documents.json"
)
CDRH_HOME = "https://www.fda.gov/medical-devices/device-advice-comprehensive-regulatory-assistance/guidance-documents-medical-devices-and-radiation-emitting-products"
EU_LAWS = "https://health.ec.europa.eu/medical-devices-new-regulations/overview_en"
MDCG = "https://health.ec.europa.eu/medical-devices-sector/new-regulations/guidance-mdcg-endorsed-documents-and-other-guidance_en"
CHINA_LAWS = {
    "法规": "https://www.nmpa.gov.cn/xxgk/fgwj/flxzhfg/index.html",
    "部门规章": "https://www.nmpa.gov.cn/xxgk/fgwj/nbmgzh/index.html",
    "规范性文件": "https://www.nmpa.gov.cn/xxgk/fgwj/xzhgfxwj/index.html",
}
CMDE = {
    "指导原则": "https://www.cmde.org.cn/flfg/zdyz/index.html",
    "临床评价路径推荐": "https://www.cmde.org.cn/spkx/lchpjljtj/index.html",
    "审评报告": "https://www.cmde.org.cn/xwdt/shpbg/index.html",
    "共性问题": "https://www.cmde.org.cn/splt/ltgxwt/index.html",
    "交流园地": "https://www.cmde.org.cn/splt/index.html",
}


def init(db):
    db.executescript("""
        CREATE TABLE IF NOT EXISTS archive_pages(url TEXT PRIMARY KEY, checked TEXT, n INTEGER);
        CREATE TABLE IF NOT EXISTS archive_status(label TEXT PRIMARY KEY, status TEXT, url TEXT);
        CREATE TABLE IF NOT EXISTS regulatory_topics(id INTEGER PRIMARY KEY, topic TEXT NOT NULL);
    """)


def progress(c, label, status, url):
    with c.connection() as db:
        db.execute(
            "INSERT OR REPLACE INTO archive_status VALUES(?,?,?)", (label, status, url)
        )


def historic_page(c, url, channel):
    data = c.fetch_once(url)
    specialized = channel in CHINA_LAWS
    rows = c.parse_listings(url, data, include_samr=specialized)
    with c.connection() as db:
        for link, title, day in rows:
            if specialized and not re.search("医疗器械|体外诊断试剂|药械组合", title):
                continue
            old = db.execute("SELECT id FROM entries WHERE path=?", (link,)).fetchone()
            if specialized and not old:
                old = db.execute(
                    "SELECT id FROM entries WHERE origin='official' AND published=? AND terms=?",
                    (day, c.norm(title)),
                ).fetchone()
            if old:
                if specialized:
                    record_topic(c, db, old[0], channel)
                continue
            kind, stages, code, year, flag = classify(title, "")
            section = "行业标准公告" if "/ylqxhybzhgg/" in link else channel
            if specialized:
                section = "法规文件"
            if section == "政策解读":
                kind = "解读与参考"
            elif section == "行业标准公告":
                kind = "标准与目录"
            elif kind != "指导原则与指南":
                kind = "法规相关资料"
            stages = [x for x in stages if x < 10] + [
                10 if kind == "标准与目录" else 11
            ]
            meta = {"发布机构": "国家药品监督管理局", "发布日期": day, "栏目": section}
            c.store(
                db,
                link,
                title,
                "国家药监局 · " + section,
                None,
                c.now(),
                "",
                (kind, stages, code, year, flag),
                published=day,
                meta=meta,
            )
            if specialized:
                record_topic(
                    c,
                    db,
                    db.execute(
                        "SELECT id FROM entries WHERE path=?", (link,)
                    ).fetchone()[0],
                    channel,
                )
        db.execute(
            "INSERT OR REPLACE INTO archive_pages VALUES(?,?,?)",
            (url, c.now(), len(rows)),
        )
    match = re.search(r"gotoPage\((\d+),", data)
    return int(match[1]) if match else 1


def record_topic(c, db, doc_id, topic):
    updated = db.execute(
        """INSERT INTO regulatory_topics VALUES(?,?) ON CONFLICT(id) DO UPDATE
           SET topic=excluded.topic WHERE topic<>excluded.topic""",
        (doc_id, topic),
    )
    if updated.rowcount:
        c.changed(db)


def nmpa(c, channel, total):
    url = CHINA_LAWS.get(channel) or c.SOURCES[channel]
    label = "NMPA · " + channel
    with c.connection() as db:
        previous = db.execute(
            "SELECT status FROM archive_status WHERE label=?", (label,)
        ).fetchone()
        if previous and (stored := re.search(r"/ (\d+) 页", previous[0])):
            total = int(stored[1])
        good = {
            r[0]
            for r in db.execute(
                "SELECT url FROM archive_pages WHERE checked >= date('now','-30 days')"
            )
        }
    try:
        total = historic_page(c, url, channel)
        good.add(url)
    except (OSError, ValueError) as error:
        logging.warning("%s 首页暂不可用：%s", label, error)
    if not total:
        progress(c, label, "目录暂不可用", url)
        return
    pages = [url] + [urljoin(url, f"index_{n}.html") for n in range(1, total)]
    complete = len(set(pages) & good)
    progress(c, label, f"{complete} / {total} 页", url)
    for page in pages[1:]:
        if page in good:
            continue
        time.sleep(0.6)
        try:
            historic_page(c, page, channel)
        except (OSError, ValueError):
            continue
        complete += 1
        progress(c, label, f"{complete} / {total} 页", url)


def sync_china(c):
    for name, pages in [
        ("法规文件", 45),
        ("政策解读", 12),
        ("行业标准公告", 0),
        ("公告通告", 0),
    ]:
        nmpa(c, name, pages)


def sync_laws(c):
    for channel in CHINA_LAWS:
        nmpa(c, channel, 0)


def save_cmde(c, topic, rows, *, from_index=False):
    kind = {
        "审评报告": "申报与开发案例",
        "指导原则": "指导原则与指南",
    }.get(topic, "解读与参考")
    with c.connection() as db:
        for link, title, day in rows:
            if not regulators.allowed(link, "www.cmde.org.cn") or not title:
                continue
            if day and datetime.date.fromisoformat(day) > datetime.date.today():
                continue
            old = db.execute(
                "SELECT name,meta,published FROM entries WHERE path=?", (link,)
            ).fetchone()
            if old and (
                from_index
                or (
                    old[0] == title
                    and old[2] == day
                    and not json.loads(old[1]).get("索引来源")
                )
            ):
                continue
            meta = {"地区": "NMPA", "栏目": topic, "发布机构": "国家药监局器审中心"}
            if from_index:
                meta["索引来源"] = "知库链接汇总表"
            c.store(
                db,
                link,
                title,
                "器审中心 · " + topic,
                None,
                c.now(),
                "",
                (kind, [5 if topic == "临床评价路径推荐" else 6, 11], "", "", ""),
                published=day,
                meta=meta,
            )


def cmde_entries(url, data):
    directory = url.rsplit("/", 1)[0] + "/"
    rows = []
    for item in re.findall(r"<li\b[^>]*>(.*?)</li>", data, re.I | re.S):
        anchor = re.search(
            r"""<a\b[^>]*href=["']([^"']+)["'][^>]*>(.+?)</a>""",
            item, re.I | re.S,
        )
        date = re.search(r"\d{4}-\d{2}-\d{2}", html_text(item))
        if not anchor or not date:
            continue
        link = urljoin(url, anchor[1])
        if not link.startswith(directory) or not re.search(r"/\d+\.html$", link):
            continue
        if url == CMDE["交流园地"] and "/ltgxwt/" in link:
            continue
        rows.append((link, html_text(anchor[2]), date[0]))
    return rows


def sync_cmde(c):
    for topic, url in CMDE.items():
        label = "器审中心 · " + topic
        try:
            data = download(c, url)
            rows = cmde_entries(url, data)
            if not rows:
                raise ValueError("目录未返回带日期的文件")
            save_cmde(c, topic, rows)
            status = f"最新目录 {len(rows)} 条"
        except (OSError, ValueError) as error:
            logging.warning("%s 暂不可用：%s", label, error)
            status = "暂不可用，保留已有索引"
        progress(c, label, status, url)


def download(c, url):
    if not regulators.allowed(
        url,
        "www.ecfr.gov",
        "health.ec.europa.eu",
        "www.federalregister.gov",
        "www.fda.gov",
        "www.cmde.org.cn",
    ):
        raise ValueError("非预期的法规目录")
    request = Request(
        url, headers={"Accept-Encoding": "gzip", "User-Agent": "MedicalDeviceDesk/1.4"}
    )
    with build_opener(c.LocalOnlyRedirect()).open(request, timeout=35) as response:
        if response.status != 200:
            raise ValueError(f"HTTP {response.status}")
        stream = (
            gzip.GzipFile(fileobj=response)
            if response.getheader("Content-Encoding") == "gzip"
            else response
        )
        data = stream.read(48_000_001)
        if len(data) > 48_000_000:
            raise ValueError("目录过大")
        return data.decode("utf-8-sig")


def save_index(c, db, market, source, channel, link, name, date="", body="", **details):
    meta = {
        "地区": market,
        "栏目": channel,
        "发布机构": "美国 FDA" if market == "FDA" else "欧盟委员会",
        **details,
    }
    kind = "指导原则与指南" if channel == "指导原则" else "法规相关资料"
    old = db.execute(
        "SELECT e.name,e.meta,e.published,b.md FROM entries e JOIN body b USING(id) WHERE e.path=?",
        (link,),
    ).fetchone()
    if old and (old["name"], json.loads(old["meta"]), old["published"], old["md"]) == (
        name,
        meta,
        date,
        body,
    ):
        return
    c.store(
        db,
        link,
        name,
        source,
        None,
        c.now(),
        body,
        (kind, [11], "", "", "草案" if details.get("状态") == "草案" else ""),
        published=date,
        meta=meta,
    )


def plain(element):
    return " ".join("".join(element.itertext()).split())


def part_text(part):
    lines = []
    for node in part.iter():
        if node.tag == "HEAD":
            lines.append("## " + plain(node))
        elif node.tag in ("AUTH", "SOURCE", "P", "CITA", "EDNOTE"):
            lines.append(plain(node))
        elif node.tag == "TABLE":
            rows = [
                [plain(cell) for cell in row if cell.tag in ("TH", "TD")]
                for row in node.iter("TR")
            ]
            lines.append(table(rows))
        elif node.tag == "img":
            lines.append("> 图示请查看 eCFR 原文。")
    return "\n\n".join(lines)


def ecfr(c):
    listing = json.loads(download(c, ECFR + "titles.json"))["titles"]
    date = next(item["up_to_date_as_of"] for item in listing if item["number"] == 21)
    datetime.date.fromisoformat(date)
    url = ECFR + f"full/{date}/title-21.xml?chapter=I&subchapter=H"
    with c.connection() as db:
        if db.execute("SELECT 1 FROM archive_pages WHERE url=?", (url,)).fetchone():
            return
    root = ElementTree.fromstring(download(c, url))
    chapter = root.find('./DIV1[@N="21"]/DIV3[@N="I"]/DIV4[@N="H"]')
    if chapter is None or "MEDICAL DEVICES" not in chapter.findtext("HEAD", "").upper():
        raise ValueError("21 CFR 医疗器械分章无法核实")
    parts = [
        p
        for p in chapter.findall("DIV5")
        if "RESERVED" not in p.findtext("HEAD", "").upper()
    ]
    if not parts:
        raise ValueError("21 CFR 目录为空")
    source = "FDA · 21 CFR 医疗器械"
    with c.connection() as db:
        for part in parts:
            number = part.get("N")
            link = ECFR_HOME + "/part-" + number
            title = "21 CFR " + plain(part.find("HEAD"))
            save_index(
                c,
                db,
                "FDA",
                source,
                "法规文件",
                link,
                title,
                body=part_text(part),
                文号="21 CFR Part " + number,
                版本截至=date,
            )
        db.execute(
            "INSERT INTO archive_pages VALUES(?,?,?)", (url, c.now(), len(parts))
        )
    progress(c, source, f"{len(parts)} 个 Part · 版本截至 {date}", ECFR_HOME)


def cdrh_guidance(c):
    label = "FDA · CDRH 指导原则"
    rows = json.loads(download(c, CDRH_GUIDANCE))
    links = set()
    with c.connection() as db:
        for row in rows:
            anchor = re.search(r'href="([^"]+)"', row["title"])
            if not anchor:
                continue
            link = urljoin(CDRH_HOME, anchor[1])
            if not regulators.allowed(link, "www.fda.gov") or link in links:
                continue
            date = datetime.datetime.strptime(
                row["field_issue_datetime"], "%m/%d/%Y"
            ).date()
            if date > datetime.date.today():
                continue
            # FDA uses 01/01/1900 as a placeholder for undated guidance.
            published = date.isoformat() if date.year > 1900 else ""
            status = {"Draft": "草案", "Final": "正式稿"}.get(
                row["field_final_guidance_1"], ""
            )
            attachment = re.search(
                r'href="(/media/\d+/download)"',
                row.get("field_associated_media_2") or "",
            )
            save_index(
                c,
                db,
                "FDA",
                label,
                "指导原则",
                link,
                html_text(row["title"]),
                published,
                文号=html_text(row["field_docket_number"]),
                状态=status,
                正文PDF=urljoin(CDRH_HOME, attachment[1]) if attachment else "",
            )
            links.add(link)
    if not links:
        raise ValueError("CDRH 指导原则目录为空")
    progress(c, label, f"{len(links)} 份文件", CDRH_HOME)


def european_laws(c, data=None):
    if data is None:
        data = download(c, EU_LAWS)
    titles = {}
    for href, text in re.findall(
        r'<a[^>]*href="(https://eur-lex.europa.eu/[^" ]+)"[^>]*>(.*?)</a>',
        data,
        re.I | re.S,
    ):
        title = html_text(text)
        if not re.match(
            r"(?:Commission Delegated|Regulation|Directive|Council Directive|Implementing|Delegated|Decision|Corrigendum)",
            title,
            re.I,
        ):
            continue
        if "02017R0745" in href:
            title = (
                "MDR · Regulation (EU) 2017/745 on medical devices · 合并文本 "
                + href[-8:]
            )
        if "02017R0746" in href:
            title = (
                "IVDR · Regulation (EU) 2017/746 on in vitro diagnostic medical devices · 合并文本 "
                + href[-8:]
            )
        if "/eli/reg/2017/746/2023-03-20" in href:
            title += " · 合并文本 2023-03-20"
        if len(title) > len(titles.get(href, "")):
            titles[href] = title
    if not titles:
        raise ValueError("欧盟法规目录为空")
    titles["https://eur-lex.europa.eu/eli/reg/2017/745/oj/eng"] = (
        "MDR · Regulation (EU) 2017/745 on medical devices · 公布稿"
    )
    titles["https://eur-lex.europa.eu/eli/reg/2017/746/oj/eng"] = (
        "IVDR · Regulation (EU) 2017/746 on in vitro diagnostic medical devices · 公布稿"
    )
    label = "欧盟 · MDR / IVDR 与配套法规"
    with c.connection() as db:
        for link, name in titles.items():
            if db.execute(
                "SELECT 1 FROM entries WHERE json_extract(meta,'$.原文链接')=? and origin='official'",
                (link,),
            ).fetchone():
                continue
            date = "2017-05-05" if name.endswith("公布稿") else ""
            save_index(c, db, "EU", label, "法规文件", link, name, date)
    progress(c, label, f"{len(titles)} 个法规链接", EU_LAWS)


def guidance(c, data=None):
    if data is None:
        data = download(c, MDCG)
    records = {}
    for tr in re.findall(r"<tr\b[^>]*>(.*?)</tr>", data, re.I | re.S):
        cells = dict(
            re.findall(
                r'<td[^>]*data-ecl-table-header="([^"]+)"[^>]*>(.*?)</td>',
                tr,
                re.I | re.S,
            )
        )
        if not cells.get("Title"):
            continue
        refs = cells.get("Reference", "")
        name = html_text(cells["Title"])
        month = re.search(
            r"([A-Za-z]+) (20\d\d)", html_text(cells.get("Publication", ""))
        )
        try:
            date = (
                datetime.datetime.strptime(month[0], "%B %Y").strftime("%Y-%m")
                if month
                else ""
            )
        except ValueError:
            date = ""
        for href, label in re.findall(
            r'<a[^>]*href="([^"]+)"[^>]*>(.*?)</a>', refs + cells["Title"], re.S | re.I
        ):
            link = urljoin(MDCG, href.replace("&amp;", "&"))
            if (
                not regulators.allowed(link, "health.ec.europa.eu", "ec.europa.eu")
                or "/document/download/" not in link
            ):
                continue
            ref = html_text(label) or html_text(refs)
            main, _, note = name.partition("Background note")
            if ref == "Background note":
                title = ref + note
            else:
                title = main.strip() if ref in main else ref + " · " + main.strip()
            records.setdefault(link, (title, date, ref))
    if not records:
        raise ValueError("MDCG 指南目录为空")
    label = "欧盟 · MDCG 指南"
    with c.connection() as db:
        for link, (name, date, ref) in records.items():
            save_index(c, db, "EU", label, "指导原则", link, name, date, 文号=ref)
    progress(c, label, f"{len(records)} 份文件", MDCG)


def register_history(c):
    label = "FDA · 联邦公报历史目录"
    source = "FDA · 联邦公报"
    home = regulators.SOURCES[source]
    base = regulators.REGISTER.replace("per_page=20", "per_page=500")
    first = download(c, base + "&page=1")
    total = int(json.loads(first)["total_pages"])
    if not 1 <= total <= 100:
        raise ValueError("联邦公报页数异常")
    with c.connection() as db:
        good = {
            r[0]
            for r in db.execute(
                "SELECT url FROM archive_pages WHERE checked >= date('now','-30 days')"
            )
        }
    complete = 0
    for number in range(1, total + 1):
        url = base + f"&page={number}"
        if number > 1 and url in good:
            complete += 1
            continue
        try:
            content = first if number == 1 else download(c, url)
            rows = list(regulators.fda_register(content))
            with c.connection() as db:
                c.store_overseas(db, source, "FDA", rows, set())
                db.execute(
                    "INSERT OR REPLACE INTO archive_pages VALUES(?,?,?)",
                    (url, c.now(), len(rows)),
                )
            complete += 1
        except Exception:
            logging.exception("联邦公报第 %s 页暂不可用", number)
        progress(c, label, f"{complete} / {total} 页", home)
    progress(c, label, f"{complete} / {total} 页", home)


def sync_global(c):
    for fn, label, url in [
        (ecfr, "FDA · 21 CFR 医疗器械", ECFR_HOME),
        (cdrh_guidance, "FDA · CDRH 指导原则", CDRH_HOME),
        (european_laws, "欧盟 · MDR / IVDR 与配套法规", EU_LAWS),
        (guidance, "欧盟 · MDCG 指南", MDCG),
        (
            register_history,
            "FDA · 联邦公报历史目录",
            regulators.SOURCES["FDA · 联邦公报"],
        ),
    ]:
        try:
            fn(c)
        except Exception:
            logging.exception("同步历史目录失败 %s", label)
            progress(c, label, "暂不可用，保留上次索引", url)
