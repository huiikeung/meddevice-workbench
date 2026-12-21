"""Local reader for the yd2025 index and HTML chunks."""

import html
import json
import re
from functools import lru_cache

from locations import DATA

DIRECTORY = DATA / "yd2025"


@lru_cache(maxsize=1)
def catalogue():
    index = json.loads((DIRECTORY / "index.json").read_text(encoding="utf8"))
    volumes = {}
    for item in index.values():
        # Only the breadcrumbs consistently include the section in this edition.
        _, volume, section = item["b"]
        sections = volumes.setdefault(volume, {})
        sections[section] = sections.get(section, 0) + 1
    return index, volumes


@lru_cache(maxsize=2)
def chunk(number):
    path = DIRECTORY / f"chunk{int(number)}.json"
    return json.loads(path.read_text(encoding="utf8"))


@lru_cache(maxsize=1)
def full_text():
    index, _ = catalogue()
    return {
        key: html.unescape(re.sub(r"<[^>]+>", "", chunk(item["ci"])[key])).casefold()
        for key, item in index.items()
    }


def browse(query):
    index, volumes = catalogue()
    if "id" in query:
        key = query["id"]
        item = index[key]
        return {"path": item["b"], "title": item["t"], "html": chunk(item["ci"])[key]}

    terms = query.get("q", "")[:240].casefold().split()[:10]
    bodies = full_text() if terms and query.get("full") else None
    volume = query.get("volume")
    section = query.get("section")
    matches = []
    for key, item in index.items():
        _, part, group = item["b"]
        if (volume and part != volume) or (section and group != section):
            continue
        title = item["t"].casefold()
        if all(term in title for term in terms):
            matches.append((0, key))
        elif bodies and all(
            term in title or term in part or term in group or term in bodies[key]
            for term in terms
        ):
            matches.append((1, key))
    matches.sort(key=lambda match: match[0])
    start = max(0, int(query.get("page", 0))) * 30
    return {
        "volumes": volumes,
        "size": len(index),
        "total": len(matches),
        "rows": [
            {"id": key, "title": index[key]["t"], "path": index[key]["b"][1:]}
            for _, key in matches[start : start + 30]
        ],
    }
