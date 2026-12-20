"""Local document extraction and lifecycle classification."""

import csv
import io
import re
import shutil
import subprocess
import tempfile
import zipfile
from html.parser import HTMLParser
from pathlib import Path
from posixpath import dirname, join, normpath
from xml.etree import ElementTree as ET

FORMATS = set(
    "pdf md markdown txt doc docx ppt pptx xls xlsx csv html htm rtf png jpg jpeg webp tif tiff".split()
)
RULES = [
    "调研|市场|竞品|用户需求|行业报告|可行性",
    "分类界定|分类目录",
    "立项|项目计划|策略",
    "研发|设计|开发|风险管理|风险分析|可用性|软件需求|技术要求|原型",
    "验证|试验报告|测试|检测|检验|生物相容|电磁兼容|型检",
    "临床|试验方案|循证|伦理|同品种",
    "注册|申报|审评|补正|备案|受理",
    "体系|质量|内审|管理评审|供应商|GMP|13485|CAPA",
    "生产|制造|工艺|放行|作业指导|批记录",
    "上市后|不良事件|召回|投诉|再评价|售后|警戒",
]
STANDARD = re.compile(
    r"(?<![a-z])((?:GBZ?|YY|WS)\s*[/／]?\s*T?|ISO|IEC)\s*(\d{2,6}(?:[.-]\d{1,3}(?!\d))*)(?:[—–\-_：: ]+((?:19|20)\d{2}))?",
    re.I,
)
KINDS = [
    "产品与技术资料",
    "体系文件",
    "培训讲义",
    "模板与样表",
    "申报与开发案例",
    "法规相关资料",
    "指导原则与指南",
    "标准与目录",
    "解读与参考",
]
REG_KINDS = set(KINDS[5:])

ENGLISH_STAGES = [
    "market research|feasibility|user needs",
    "classification|qualification|device status",
    "strategy|development plan|pre-submission",
    "design|software|risk management|usability|cybersecurity|artificial intelligence",
    "verification|validation|testing|biocompatibility|performance evaluation|standards",
    "clinical|investigational|human subjects|pmcf",
    "premarket|510[ (]*k|submission|clearance|approval|conformity assessment|registration|technical documentation",
    "quality|inspection|audit|qmsr|capa",
    "manufacturing|production|sterilization|labeling|labelling",
    "post[- ]?market|adverse event|recall|surveillance|vigilance|safety alert|field safety",
]


def official_stages(title):
    return {
        i
        for i, pattern in enumerate(ENGLISH_STAGES)
        if re.search(pattern, title, re.IGNORECASE)
    }


def executable(name):
    path = shutil.which(name)
    if path:
        return path
    for folder in (
        "/opt/homebrew/bin",
        "/usr/local/bin",
        "/Applications/LibreOffice.app/Contents/MacOS",
    ):
        if (Path(folder) / name).is_file():
            return str(Path(folder) / name)
    return None


def classify(path, md):
    sample = path + " " + md[:160]
    std = STANDARD.search(sample)
    code = year = ""
    if std:
        prefix = re.sub(r"\s", "", std[1].upper()).replace("／", "/")
        code = re.sub(r"^(GBZ?|YY|WS)T$", r"\1/T", prefix) + " " + std[2]
        year = std[3] or ""
    if re.search("模板|模版|样表|空表|表单", path):
        kind = "模板与样表"
    elif re.search("案例|审评报告|个案", path):
        kind = "申报与开发案例"
    elif re.search("解读|问答|解析", path):
        kind = "解读与参考"
    elif re.search("培训|课程|课件|讲义", path):
        kind = "培训讲义"
    elif re.search("指导原则|指南", path):
        kind = "指导原则与指南"
    elif re.search("法律|法规|管理办法|条例|监督管理规定|药监局.*公告", path):
        kind = "法规相关资料"
    elif std or re.search("国家标准|行业标准|标准目录|标准汇编", sample):
        kind = "标准与目录"
    elif re.search("指导原则|指南", sample):
        kind = "指导原则与指南"
    elif re.search("管理办法|条例|监督管理规定", sample):
        kind = "法规相关资料"
    elif re.search("质量体系|程序文件|质量手册", path):
        kind = "体系文件"
    else:
        kind = "产品与技术资料"
    stages = [i for i, rule in enumerate(RULES) if re.search(rule, path, re.I)]
    stages.extend(official_stages(path))
    if not stages:
        stages = [i for i, rule in enumerate(RULES) if re.search(rule, md[:750], re.I)][
            :3
        ]
    if kind in REG_KINDS:
        stages.append(10 if kind == "标准与目录" else 11)
    if kind == "申报与开发案例" and not stages:
        stages.append(6)
    flag = re.search("征求意见稿|报批稿|送审稿|草案|已废止|作废", sample)
    return (
        kind,
        sorted(set(stages)) or [13],
        code,
        year,
        flag[0] + " · 待核实" if flag else "",
    )


class HtmlText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.out = []
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "head", "noscript"):
            self.skip += 1
        if tag in ("br", "p", "div", "li", "tr", "h1", "h2", "h3"):
            self.out.append("\n")
        if tag == "td":
            self.out.append("　")

    def handle_endtag(self, tag):
        if tag in ("script", "style", "head", "noscript"):
            self.skip = max(0, self.skip - 1)
        if tag in ("p", "div", "tr", "li", "h1", "h2", "h3"):
            self.out.append("\n")

    def handle_data(self, s):
        if not self.skip:
            self.out.append(s)


def html_text(s):
    parser = HtmlText()
    parser.feed(s)
    parser.close()
    return "\n\n".join(
        line.strip() for line in "".join(parser.out).splitlines() if line.strip()
    )


def clean(s):
    return re.sub(r"[ \t\u00a0\u3000]+", " ", s.replace("\x00", "")).strip()


def escape(s):
    return clean(s).replace("|", "&#124;").replace("\n", "<br>")


def table(rows):
    if not rows:
        return ""
    n = max(len(r) for r in rows)
    if not n:
        return ""
    lines = []
    for row in rows:
        cells = [escape(t) for t in row] + [""] * (n - len(row))
        lines.append("| " + " | ".join(cells) + " |")
    lines.insert(1, "| " + " | ".join(["---"] * n) + " |")
    return "\n".join(lines)


def text(n):
    return clean("".join(e.text or "" for e in n.iterfind(".//{*}t")))


def value(n):
    if n is None:
        return ""
    return next((v for k, v in n.attrib.items() if k.endswith("}val")), "")


def xml(z, path):
    return ET.fromstring(z.read(path))


def paragraph(n):
    s = text(n)
    if not s:
        return ""
    style = value(n.find("./{*}pPr/{*}pStyle"))
    lvl = re.fullmatch("(?:Heading|标题|heading)?([1-6])", style)
    if lvl:
        return "#" * min(int(lvl[1]) + 1, 6) + " " + s
    if len(s) < 65 and re.match(
        "^([一二三四五六七八九十]+、|第[一二三四五六七八九十0-9]+章|[0-9]+[.、] +)", s
    ):
        return "## " + s
    if n.find("./{*}pPr/{*}numPr") is not None:
        return "- " + s
    return s


def grid(node):
    output = []
    for row in node.findall("./{*}tr"):
        cells = []
        for cell in row.findall("./{*}tc"):
            content = "\n".join(
                filter(None, [text(p) for p in cell.iterfind(".//{*}p")])
            )
            cells.append(content)
            span = value(cell.find("./{*}tcPr/{*}gridSpan"))
            if span.isdigit():
                cells.extend([""] * min(90, int(span) - 1))
        output.append(cells)
    return table(output)


def word(z):
    body = xml(z, "word/document.xml").find(".//{*}body")
    blocks = []

    def add(n):
        for child in n:
            if not isinstance(child.tag, str):
                continue
            tag = child.tag.split("}")[-1]
            if tag == "p":
                blocks.append(paragraph(child))
            elif tag == "tbl":
                blocks.append(grid(child))
            elif tag in ["sdt", "sdtContent", "customXml", "ins"]:
                add(child)

    add(body)
    return "\n\n".join(filter(None, blocks))


def rels(z, name):
    file = join(dirname(name), "_rels", Path(name).name + ".rels")
    if file not in z.namelist():
        return {}
    return {
        n.get("Id"): normpath(join(dirname(name), n.get("Target"))).lstrip("/")
        for n in xml(z, file)
        if n.get("TargetMode") != "External"
    }


def ppt(z):
    main = "ppt/presentation.xml"
    links = rels(z, main)
    slides = []
    for n in xml(z, main).iterfind("./{*}sldIdLst/{*}sldId"):
        rid = next((v for k, v in n.attrib.items() if k.endswith("}id")), None)
        if rid in links:
            slides.append(links[rid])
    if not slides:
        slides = sorted(
            [n for n in z.namelist() if re.fullmatch("ppt/slides/slide[0-9]+.xml", n)],
            key=lambda x: int(re.search("[0-9]+", x)[0]),
        )
    parts = []
    for idx, name in enumerate(slides, 1):
        slide = xml(z, name)
        lines = []
        for n in slide.iter():
            if not isinstance(n.tag, str):
                continue
            if n.tag.endswith("}tbl"):
                lines.append(grid(n))
            if n.tag.endswith("}sp"):
                lines.extend(
                    [text(p) for p in n.iterfind("./{*}txBody/{*}p") if text(p)]
                )
        hidden = slide.get("show") == "0"
        body = "\n\n".join(lines)
        parts.append(
            "## 第 "
            + str(idx)
            + " 页"
            + ("（隐藏页）" if hidden else "")
            + "\n\n"
            + (body.strip() or "本页无可提取文字，请查看原幻灯片。")
        )
    return "\n\n".join(parts)


def excel(z):
    keys = rels(z, "xl/workbook.xml")
    strings = (
        [text(n) for n in xml(z, "xl/sharedStrings.xml")]
        if "xl/sharedStrings.xml" in z.namelist()
        else []
    )
    blocks = []
    for sheet in xml(z, "xl/workbook.xml").iterfind(".//{*}sheet"):
        name = keys[next(v for k, v in sheet.attrib.items() if k.endswith("}id"))]
        rows = []
        for r in xml(z, name).iterfind(".//{*}sheetData/{*}row"):
            row = []
            for cell in r.findall("{*}c"):
                col = 0
                for letter in re.findall("[A-Z]", cell.get("r", "")):
                    col = col * 26 + ord(letter) - 64
                v = cell.findtext("{*}v", "") or text(cell)
                if not v:
                    continue
                if col > 256:
                    raise ValueError("超宽表格")
                if cell.get("t") == "s" and v:
                    v = strings[int(v)]
                row.extend([""] * max(0, col - 1 - len(row)))
                row.append(v)
            if any(row):
                rows.append(row)
        if rows:
            blocks.extend(["## " + sheet.get("name", "工作表"), table(rows)])
    return "\n\n".join(blocks)


def extract(path):
    ext = path.suffix.lower()[1:]
    if path.stat().st_size > 64000000:
        return ""
    if ext in ("docx", "pptx", "xlsx"):
        with zipfile.ZipFile(path) as z:
            if (
                sum(f.file_size for f in z.infolist() if f.filename.endswith(".xml"))
                > 48000000
            ):
                return ""
            return {"docx": word, "pptx": ppt, "xlsx": excel}[ext](z)
    if ext in ("doc", "ppt", "xls", "rtf"):
        office = executable("soffice")
        if not office:
            return ""
        with tempfile.TemporaryDirectory() as tmp:
            dest = "docx" if ext == "rtf" else ext + "x"
            subprocess.run(
                [
                    office,
                    "-env:UserInstallation=" + (Path(tmp) / "profile").as_uri(),
                    "--headless",
                    "--convert-to",
                    dest,
                    "--outdir",
                    tmp,
                    str(path),
                ],
                capture_output=True,
                timeout=55,
                check=True,
            )
            return extract(Path(tmp) / (path.stem + "." + dest))
    if ext == "pdf":
        pdftotext = executable("pdftotext")
        if not pdftotext:
            return ""
        raw = subprocess.run(
            [pdftotext, "-enc", "UTF-8", str(path), "-"],
            capture_output=True,
            timeout=45,
            check=True,
        ).stdout.decode()
        return "\n\n".join(
            "## PDF 第 %d 页\n\n%s" % (i, s.strip())
            for i, s in enumerate(raw.split("\f"), 1)
            if s.strip()
        )
    if ext not in ("md", "markdown", "txt", "html", "htm", "csv"):
        return ""
    raw = path.read_bytes()
    try:
        s = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        s = raw.decode("gb18030")
    if ext == "csv":
        return table(list(csv.reader(io.StringIO(s))))
    if ext in ("html", "htm"):
        return html_text(s)
    return s.replace("\r\n", "\n").strip()
