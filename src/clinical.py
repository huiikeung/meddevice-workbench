"""Search the local CMDE clinical evaluation path tables, keeping the original conditions."""

import re
import zipfile
from functools import lru_cache
from pathlib import PurePosixPath
from xml.etree.ElementTree import ParseError

from documents import rels, text, xml

RID = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


def cells(root, strings):
    values = {}
    for cell in root.iterfind(".//{*}sheetData/{*}row/{*}c"):
        value = cell.findtext("{*}v", "") or text(cell)
        if value:
            if cell.get("t") == "s":
                value = strings[int(value)]
            values[cell.get("r")] = value.strip()
    # Only repeat values explicitly merged down the same column.
    for region in root.iterfind(".//{*}mergeCell"):
        match = re.fullmatch(r"([A-K])(\d+):\1(\d+)", region.get("ref"))
        if match:
            col, first, last = match.groups()
            for index in range(int(first) + 1, min(int(last), 10000) + 1):
                values.setdefault(col + str(index), values.get(col + first, ""))
    return values


def product_rows(sheet, root, strings, supplement):
    values = cells(root, strings)
    if supplement:
        if values.get("B3") != "分类编码" or values.get("K4") != "临床试验":
            raise ValueError("增补表列名已变更")
    elif values.get("C2") != "二级产品类别" or values.get("J3") != "临床试验":
        raise ValueError("子目录列名已变更")
    for row in root.iterfind(".//{*}sheetData/{*}row"):
        number = row.get("r")
        if int(number) < (5 if supplement else 4):
            continue
        columns = [values.get(col + number, "") for col in "ABCDEFGHIJK"]
        if supplement:
            code, group, category, description, use, names, grade, *paths = columns[1:]
        else:
            primary, group, secondary, description, use, names, grade, *paths = columns[
                :10
            ]
            code = sheet[:2]
            if primary.isdigit():
                code += "-" + primary.zfill(2)
            category = secondary
            if secondary[:2].isdigit():
                code += "-" + secondary[:2]
                category = secondary[2:].strip()
            # The joint prosthesis rows include an extra product subtype in D.
            if category == "关节置换植入物" and columns[7] == "Ⅲ":
                category, description, use, names, grade, *paths = columns[3:]
        if not any([category, names, *paths]):
            continue
        yield dict(
            code=code,
            group=group,
            category=category,
            use=use,
            names=names,
            grade=grade,
            paths=paths,
            sheet=sheet,
            row=number,
            description=description,
        )


@lru_cache(maxsize=2)
def workbook(path, modified, supplement):
    with zipfile.ZipFile(path) as book:
        strings = [text(n) for n in xml(book, "xl/sharedStrings.xml")]
        targets = rels(book, "xl/workbook.xml")
        links = {}
        products = []
        for sheet in xml(book, "xl/workbook.xml").iterfind(".//{*}sheet"):
            name = sheet.get("name")
            file = targets[sheet.get(RID)]
            root = xml(book, file)
            if name == "目录":
                directory = cells(root, strings)
                part = PurePosixPath(file)
                relations = part.parent / "_rels" / (part.name + ".rels")
                urls = {r.get("Id"): r.get("Target") for r in xml(book, str(relations))}
                for anchor in root.iterfind(".//{*}hyperlink"):
                    ref = anchor.get("ref")
                    if not ref.startswith("B"):
                        continue
                    url = urls.get(anchor.get(RID), "")
                    if re.fullmatch(
                        r"https://www\.cmde\.org\.cn/xwdt/[a-z/]+/\d+\.html", url
                    ):
                        label = directory.get("A" + ref[1:], "")
                        if label or "2024年增补" in directory.get(ref, ""):
                            links[label or "增加产品"] = url
            else:
                products.extend(product_rows(name, root, strings, supplement))
        return products, links


def search(db, source, query, offset, norm):
    files = db.execute("""SELECT path, name FROM legacy WHERE ext='xlsx' AND
        (name LIKE '%临床评价推荐路径汇总表网页链接.xlsx'
         OR name LIKE '%2024年第11号%临床评价推荐路径（2024年增补）.xlsx')
        ORDER BY name LIKE '%增补%' DESC""")
    terms = [norm(term) for term in query.split()]
    unique = {}
    links = {}
    warnings = []
    for path, name in files:
        file = source / path
        try:
            rows, urls = workbook(file, file.stat().st_mtime_ns, "增补" in name)
        except (
            OSError,
            zipfile.BadZipFile,
            KeyError,
            IndexError,
            ValueError,
            ParseError,
        ):
            warnings.append("无法读取 " + name)
            continue
        links.update(urls)
        for row in rows:
            # The main workbook also includes the 2024 supplement. Prefer the
            # supplement notice, retaining distinct uses and route conditions.
            key = (
                row["code"],
                row["category"],
                row["description"],
                row["use"],
                row["names"],
                row["grade"],
                *row["paths"],
            )
            unique.setdefault(key, row)
            if row["sheet"] != "增加产品" and unique[key] is not row:
                unique[key] = dict(unique[key], directory=row["sheet"])
    results = []
    for row in unique.values():
        label = row["category"] or row["paths"][0]
        key = norm(
            " ".join(
                [
                    row.get("directory", row["sheet"]),
                    row["code"],
                    row["group"],
                    label,
                    row["names"],
                ]
            )
        )
        if all(term in key for term in terms):
            results.append(row)
    if not results and not terms and not warnings:
        warnings.append("本地知库未找到临床路径汇总表")
    page = [
        dict(row, web=links.get(row["sheet"])) for row in results[offset : offset + 10]
    ]
    return dict(total=len(results), rows=page, warnings=warnings)
