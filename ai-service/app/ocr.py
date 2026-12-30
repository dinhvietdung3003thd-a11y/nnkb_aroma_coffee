import csv
import hashlib
import io
import os
import re
import subprocess
import threading
from pathlib import Path
from secrets import compare_digest
from typing import Literal
from uuid import UUID

import numpy as np
import pypdfium2 as pdf
from fastapi import APIRouter, Header, HTTPException, Response
from PIL import Image, ImageFilter, ImageOps
from pydantic import BaseModel, ConfigDict, Field

from .invoice import candidates

router = APIRouter()
# PDFium must not process concurrent documents in the same process.
slot = threading.Lock()
MAX_PIXELS = 16_000_000


class Extract(BaseModel):
    model_config = ConfigDict(extra="forbid")
    jobId: UUID
    sha256: str = Field(pattern="^[0-9a-f]{64}$")
    language: Literal["vie+eng", "vie", "eng"] = "vie"


def pages(raw):
    if raw.startswith(b"%PDF-"):
        if re.search(rb"/(JavaScript|JS|Launch|EmbeddedFile|OpenAction|RichMedia)\b", raw):
            raise ValueError("active content")
        with pdf.PdfDocument(raw) as doc:
            if not 1 <= len(doc) <= 10:
                raise ValueError("page count")
            for n in range(len(doc)):
                page = doc[n]
                w, h = page.get_size()
                if not 1 <= min(w, h) <= max(w, h) <= 5000:
                    raise ValueError("page dimensions")
                scale = min(3, 3200 / max(w, h))
                bitmap = page.render(scale=scale, grayscale=True)
                yield bitmap.to_pil().copy()
                bitmap.close()
                page.close()
        return
    with Image.open(io.BytesIO(raw), formats=("JPEG", "PNG")) as image:
        if image.width * image.height > MAX_PIXELS or getattr(image,"n_frames",1) != 1:
            raise ValueError("image dimensions")
        yield ImageOps.exif_transpose(image).convert("L")


def prepare(image):
    image.thumbnail((3200, 3200))
    image = ImageOps.autocontrast(image.filter(ImageFilter.MedianFilter(3)))
    sample = image.copy()
    sample.thumbnail((720, 720))

    def score(angle):
        rows = np.asarray(sample.rotate(angle, fillcolor=255)) < 160
        return np.var(rows.sum(axis=1))

    angle = max([0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5], key=score)
    return image.rotate(angle, expand=True, fillcolor=255, resample=Image.Resampling.BICUBIC), angle


def read_lines(image, page, language):
    stream = io.BytesIO()
    image.save(stream, format="PNG")
    proc = subprocess.run(
        ["tesseract", "stdin", "stdout", "-l", language, "--psm", "6", "tsv"],
        input=stream.getvalue(), capture_output=True, check=True, timeout=20,
    )
    groups = {}
    for row in csv.DictReader(io.StringIO(proc.stdout.decode()), delimiter="\t", quoting=csv.QUOTE_NONE):
        if row["level"] != "5" or not row["text"].strip():
            continue
        group = (row["block_num"], row["par_num"], row["line_num"])
        groups.setdefault(group, []).append(row)
    for words in groups.values():
        box = []
        for axis, size in [("left", "width"), ("top", "height")]:
            box.append(min(int(w[axis]) for w in words))
            box.append(max(int(w[axis]) + int(w[size]) for w in words))
        yield dict(page=page, text=" ".join(w["text"] for w in words)[:512],
                   box=[box[0], box[2], box[1], box[3]],
                   confidence=round(sum(float(w["conf"]) for w in words) / len(words), 2))


def recognize(raw, language):
    lines, geometry = [], []
    for i, original in enumerate(pages(raw), 1):
        image, angle = prepare(original)
        geometry.append(dict(width=image.width, height=image.height, angle=angle))
        lines.extend(read_lines(image, i, language))
        if len(lines) > 1000:
            raise ValueError("too many lines")
    return dict(pages=geometry, lines=lines, candidates=candidates(lines), modelVersion="tesseract-v1")


class Page(Extract):
    page: int = Field(ge=1, le=10)


@router.post("/v1/ocr/page")
def preview(job: Page, authorization: str = Header("")):
    return extract(job, authorization)


@router.post("/v1/ocr/extract")
def extract(job: Extract, authorization: str = Header("")):
    token = os.getenv("AI_SERVICE_TOKEN")
    if not token or not compare_digest(authorization.encode(), f"Bearer {token}".encode()):
        raise HTTPException(401)
    if os.getenv("AI_OCR") != "true":
        raise HTTPException(503)
    if not slot.acquire(timeout=7 if isinstance(job, Page) else 2):
        raise HTTPException(429)
    try:
        path = Path(os.getenv("OCR_ROOT", "/invoices")) / str(job.jobId)
        if path.is_symlink() or not path.is_file():
            raise HTTPException(404)
        limit = min(10, int(os.getenv("OCR_MAX_MB", "10"))) * 1024**2
        with path.open("rb") as source:
            raw = source.read(limit + 1)
        if not 0 < len(raw) <= limit:
            raise HTTPException(413)
        if hashlib.sha256(raw).hexdigest() != job.sha256:
            raise HTTPException(409)
        if isinstance(job, Page):
            for index, image in enumerate(pages(raw), 1):
                if index == job.page:
                    buf = io.BytesIO()
                    prepare(image)[0].save(buf, format="PNG")
                    return Response(buf.getvalue(), media_type="image/png")
            raise HTTPException(404)
        return recognize(raw, job.language)
    except HTTPException:
        raise
    except (subprocess.SubprocessError, FileNotFoundError):
        raise HTTPException(503, "OCR unavailable") from None
    except Exception:
        raise HTTPException(422, "Cannot read document") from None
    finally:
        slot.release()
