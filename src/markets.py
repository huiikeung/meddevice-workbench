"""Region of the material, independent of its lifecycle stage and file type."""

import re
import sqlite3
import unicodedata
from contextlib import closing
from functools import lru_cache

import editions

REGIONS = ("NMPA", "FDA", "EU", "OTHER")
MARKERS = {
    "NMPA": re.compile(
        r"NMPA|CMDE|CFDA|中国|国家药监局|国家药品监督管理局|器审中心|国械注|国标行标|卫生标准|团体标准|注册分类标准|"
        r"国内[一二三]类|[一二三]类备案|一类医疗器械备案|药监发|药品监督管理局|市场监督管理局|"
        r"注册与备案管理办法|注册审查指导原则|注册申报资料要求|医疗器械监督管理条例|国家局审评中心|"
        r"(?<![A-Z])(?:GBZ?|YY|WS)[ +]*(?:/?T)?[ +]*\d{2,}",
        re.IGNORECASE,
    ),
    "FDA": re.compile(
        r"(?<![A-Z])FDA|美国|510\s*\(?K\)?|21\s*CFR|CDRH|eSTAR\b|"
        r"(?<![A-Z])(?:PMA|QMSR|USP|USA)(?![A-Z])|U\.S\. Food and Drug",
        re.IGNORECASE,
    ),
    "EU": re.compile(
        r"欧盟|欧洲药典|欧共体|CE认证|CE注册|CE技术文件|MDCG|EUDAMED|MEDDEV|"
        r"(?<![A-Z])(?:EU|IVDR|MDR|MDD|IVDD|PMCF|GSPR)(?![A-Z])|"
        r"(?<![A-Z])EN\s*(?:ISO|IEC)?\s*\d{2,}",
        re.IGNORECASE,
    ),
}


def classify(path, name, source="", excerpt=""):
    if source == "国家药监局" or (
        source == "05-产品知识库" and "/05-Q&A/交流园地/" in path
    ):
        return "NMPA"
    if "其他国家与地区法规" in path or "多市场" in path:
        return "OTHER"
    if "/02-药典/" in path or path.startswith("02-药典/"):
        for label, region in [
            ("美国药典", "FDA"),
            ("欧洲药典", "EU"),
            ("中国药典", "NMPA"),
        ]:
            if label in path:
                return region
        return "OTHER"
    # A US Medical Device Reporting document may also be abbreviated MDR.
    if source == "02-FDA":
        return "OTHER" if "欧盟" in name else "FDA"
    if source == "03-MDR":
        return "EU"
    if re.match(r"(?:GBZ?|YY|WS)[ +]*(?:/?T)?[ +]*\d{2,}", name, re.IGNORECASE):
        return "NMPA"
    # An explicit title or subfolder takes precedence over the broad root.
    parts = path.rsplit("/", 1)[0].split("/") if "/" in path else []
    for part in [name, *reversed(parts), excerpt]:
        label = unicodedata.normalize("NFKC", part)
        hits = [k for k, pattern in MARKERS.items() if pattern.search(label)]
        if hits:
            return hits[0] if len(hits) == 1 else "OTHER"
    return "OTHER"


@lru_cache(maxsize=1)
def fixed_index():
    # The fixed catalogue is read-only for the lifetime of the server. OCR
    # updates its text, never its filenames or source directories.
    with closing(sqlite3.connect(editions.DB.as_uri() + "?mode=ro", uri=True)) as db:
        return {
            doc: "NMPA" if report is not None else classify(path, name, source)
            for doc, path, name, source, report in db.execute(
                "SELECT id,path,name,source,review FROM fixed"
            )
        }


def validate(value):
    if value and value not in REGIONS:
        raise ValueError("未知监管地区")
    return value
