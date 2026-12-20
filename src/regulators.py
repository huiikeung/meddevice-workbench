"""Device bulletins published by the FDA and the European Commission."""

import datetime
import json
import re
from email.utils import parsedate_to_datetime
from urllib.parse import urljoin, urlsplit
from xml.etree import ElementTree

from documents import html_text

CDRH = "https://www.fda.gov/medical-devices/medical-devices-news-and-events/cdrh-new-news-and-updates"
REGISTER = (
    "https://www.federalregister.gov/api/v1/documents.json?"
    "conditions%5Bagencies%5D%5B%5D=food-and-drug-administration&"
    "conditions%5Bterm%5D=%22medical%20devices%22&order=newest&per_page=20"
)
EU = "https://health.ec.europa.eu/node/12916/rss_en"
SOURCES = {
    "FDA · 器械与放射健康中心": CDRH,
    "FDA · 联邦公报": "https://www.federalregister.gov/agencies/food-and-drug-administration",
    "欧盟 · 医疗器械动态": "https://health.ec.europa.eu/medical-devices-sector/latest-updates_en",
}


def allowed(url, *hosts):
    parts = urlsplit(url)
    return parts.scheme == "https" and parts.netloc in hosts and "\\" not in url


def topic(title, link):
    if re.search(
        r"recall|correction:|early alert|safety communication|letters-health-care",
        title + link,
        re.I,
    ):
        return "安全警示"
    if re.search(r"guidance|MDCG|position paper", title, re.I):
        return "指导原则"
    if re.search(r"harmonised standards|consensus standards", title, re.I):
        return "行业标准"
    if "eur-lex.europa.eu" in link or re.search(
        r"implementing regulation|delegated acts", title, re.I
    ):
        return "法规文件"
    return "监管工作"


def fda_news(data):
    groups = re.findall(r"<h2[^>]*>(.*?)</h2>\s*<ul[^>]*>(.*?)</ul>", data, re.S | re.I)
    for heading, group in groups:
        try:
            date = datetime.datetime.strptime(html_text(heading), "%B %d, %Y").date()
        except ValueError:
            continue
        for href, text in re.findall(
            r"""<a\b[^>]*href=["']([^"']+)["'][^>]*>(.*?)</a>""", group, re.I | re.S
        ):
            link = urljoin(CDRH, href.replace("&amp;", "&"))
            title = html_text(text)
            if not title:
                continue
            if allowed(link, "www.fda.gov"):
                yield link, title, date, topic(title, link), {}
            elif allowed(link, "www.federalregister.gov"):
                match = re.match(
                    r"/documents/(\d{4}/\d\d/\d\d)/(\d{4}-\d+)/", urlsplit(link).path
                )
                if match:
                    published = datetime.date.fromisoformat(match[1].replace("/", "-"))
                    yield link, title, published, "联邦公报", {"文号": match[2]}


def fda_register(data):
    for row in json.loads(data)["results"]:
        title = row["title"]
        link = row["html_url"]
        if not allowed(link, "www.federalregister.gov"):
            continue
        if not any(
            agency.get("slug") == "food-and-drug-administration"
            for agency in row["agencies"]
        ):
            continue
        if not re.search(
            r"\bmedical devices?\b|\bin vitro diagnostic\b|premarket notification",
            title,
            re.I,
        ):
            continue
        meta = {"文号": row["document_number"], "原文摘要": row.get("abstract") or ""}
        category = {"Rule": "法规文件", "Proposed Rule": "法规草案"}.get(
            row["type"], "公告通告"
        )
        yield (
            link,
            title,
            datetime.date.fromisoformat(row["publication_date"]),
            category,
            meta,
        )


def eu_news(data):
    root = ElementTree.fromstring(data)
    if "Medical Devices" not in root.findtext("channel/description", ""):
        raise ValueError("欧盟订阅栏目已变化")
    for item in root.findall("channel/item"):
        title = item.findtext("title", "").strip()
        link = item.findtext("link", "").strip()
        if not title or not allowed(
            link, "health.ec.europa.eu", "ec.europa.eu", "eur-lex.europa.eu"
        ):
            continue
        date = parsedate_to_datetime(item.findtext("pubDate")).date()
        # Distinct European Commission notices can link to the same form library.
        node = item.findtext("{http://www.w3.org/2005/Atom}id", "")
        key = (
            node
            if re.fullmatch(r"https://health.ec.europa.eu/node/\d+", node)
            else link
        )
        meta = {"原文链接": link}
        description = html_text(item.findtext("description", ""))
        if description != title:
            meta["原文摘要"] = description
        channel = topic(title, link)
        if (
            channel == "监管工作"
            and not re.search(
                r"webinar|conference|recording|event|working arrangement|pilot programme",
                title,
                re.I,
            )
            and any(tag.text == "News announcement" for tag in item.findall("category"))
        ):
            channel = "公告通告"
        yield key, title, date, channel, meta


# Read the register first so its publication date, document number and abstract win.
FEEDS = [
    ("FDA · 联邦公报", "FDA", REGISTER, fda_register),
    ("FDA · 器械与放射健康中心", "FDA", CDRH, fda_news),
    ("欧盟 · 医疗器械动态", "EU", EU, eu_news),
]
