"""One offline worker for the fixed PDF backlog. Checkpoint each recognized page."""

import json
import logging
import os
import re
import sys
import time
from pathlib import Path

import editions

DATA = editions.DATA
MODEL = Path.home() / ".omlx/models/mlx-community/PaddleOCR-VL-1.8-8bit"
from file_lock import lock_exclusive
from locations import SOURCE


def active(db):
    return db.execute("SELECT active FROM control").fetchone()[0]


def process(db, row, read):
    import pypdfium2 as pdfium
    from mineru.backend.analysis.pdf.images import pdf_page_to_image

    key = row["id"]
    source = (SOURCE / row["path"]).resolve(strict=True)
    if (
        not source.is_relative_to(SOURCE.resolve())
        or source.stat().st_size > 650_000_000
    ):
        raise ValueError("文件过大或路径异常")
    data = source.read_bytes()
    if row["sha"] and editions.digest(data) != row["sha"]:
        raise ValueError("原件已变更")
    directory = DATA / "ocr-pages" / str(key)
    directory.mkdir(exist_ok=True, parents=True)
    parts = []
    missing = 0
    with pdfium.PdfDocument(data) as document:
        total = len(document)
        db.execute("UPDATE jobs SET total=?,state='识别中' WHERE id=?", (total, key))
        db.commit()
        for number in range(total):
            if not active(db):
                with db:
                    db.execute("UPDATE jobs SET state='等待中' WHERE id=?", (key,))
                return
            saved = directory / f"{number}.txt"
            if not saved.exists() or saved.stat().st_size == 0:
                page = document[number]
                try:
                    dpi = max(12, min(125, int(1120 * 72 / max(page.get_size()))))
                    image = pdf_page_to_image(page, dpi=dpi, auto_upscale=False)[
                        "img_pil"
                    ]
                    try:
                        text = read(image)
                    finally:
                        image.close()
                finally:
                    page.close()
                tmp = saved.with_suffix(".tmp")
                tmp.write_text(text)
                tmp.replace(saved)
            text = saved.read_text().strip()
            if not text:
                missing += 1
                text = "> 此页未识别出文字，请核对 PDF 原页。"
            parts.append(f"## PDF 第 {number + 1} 页\n\n{text}")
            db.execute("UPDATE jobs SET page=? WHERE id=?", (number + 1, key))
            db.commit()
    if missing == total:
        raise ValueError("整份未识别出文字")
    md = "\n\n".join(parts)
    record = dict(row, mode="含 OCR")
    meta = json.loads(row["meta"])
    meta["识别方式"] = "MinerU 页面渲染 · PaddleOCR-VL-1.8-8bit"
    if missing:
        meta["未识别页数"] = str(missing)
    editions.export(record, md)
    with db:
        editions.write_body(db, key, md)
        db.execute(
            "UPDATE fixed SET mode='含 OCR',meta=? WHERE id=?",
            (json.dumps(meta, ensure_ascii=False), key),
        )
        db.execute(
            "UPDATE jobs SET state=?,error='' WHERE id=?",
            ("待核对" if missing else "完成", key),
        )
        db.execute("UPDATE control SET rev=rev+1")


def main(db):
    import mlx.core as mx
    from mlx_vlm import generate, load
    from mlx_vlm.prompt_utils import apply_chat_template

    sys.path.append(str(DATA / "mineru-env/lib/python3.11/site-packages"))
    from mineru.backend.analysis.pdf.images import pdf_page_to_image

    if not callable(pdf_page_to_image):
        raise RuntimeError("MinerU 加载失败")
    model, processor = load(str(MODEL))
    prompt = apply_chat_template(processor, model.config, "OCR:", num_images=1)

    def read(image):
        result = generate(
            model,
            processor,
            prompt,
            image=[image],
            max_tokens=2600,
            temperature=0.0,
            verbose=False,
        )
        text = result.text.strip()
        mx.clear_cache()
        if result.generation_tokens >= 2600 or re.search(r"(.{8,60})\1{10,}", text):
            return ""
        return text

    failures = 0
    while active(db):
        if not SOURCE or not SOURCE.is_dir():
            raise RuntimeError("请重新连接原件目录后继续")
        row = db.execute(
            "SELECT f.* FROM jobs j JOIN fixed f ON f.id=j.id WHERE j.state IN ('等待中','识别中') ORDER BY j.priority DESC,j.page DESC,f.size,f.id LIMIT 1"
        ).fetchone()
        if not row:
            return
        try:
            process(db, row, read)
            failures = 0
        except Exception as exc:
            logging.exception("PDF %s", row["id"])
            with db:
                db.execute(
                    "UPDATE jobs SET state='失败',error=? WHERE id=?",
                    (str(exc)[:180], row["id"]),
                )
            failures += 1
            if failures >= 5:
                raise RuntimeError("连续 5 份解析失败，请检查挂载和模型环境后重试")
        time.sleep(0.2)


if __name__ == "__main__":
    with (DATA / "ocr.lock").open("w") as lock:
        try:
            lock_exclusive(lock)
        except BlockingIOError:
            sys.exit(0)
        if hasattr(os, "nice"):
            os.nice(10)
        db = editions.connect()
        try:
            main(db)
        except Exception as exc:
            with db:
                db.execute("UPDATE control SET active=0,error=?", (str(exc)[:200],))
            raise
