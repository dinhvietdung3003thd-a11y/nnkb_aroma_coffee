import hashlib
import io
import shutil
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFilter, ImageFont

from app.invoice import candidates
from app.main import app
from app.ocr import recognize

client = TestClient(app)
url = "/v1/ocr/extract"
headers = {"Authorization": "Bearer fixture"}
engine = pytest.mark.skipif(not shutil.which("tesseract"), reason="OCR profile required")


def invoice(n=1, fmt="PNG", blur=False):
    image = Image.new("RGB", (1200, 780), "white")
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype("DejaVuSans.ttf", 34 + n % 3)
    qty = n % 8 + 2
    price = (25 + n) * 1000
    total = qty * price + 35000
    truth = dict(supplierName="Nông Trại Mẫu", invoiceNumber=f"HD{8900+n}",
                 invoiceDate="2026-10-15", total=total, subtotal=total, tax=0)
    lines = [
        "HÓA ĐƠN BÁN HÀNG",
        "Nhà cung cấp: " + truth["supplierName"],
        "Số hóa đơn: " + truth["invoiceNumber"],
        "Ngày: 15/10/2026",
        f"Cà phê rang    {qty} kg    {price}    {qty*price}",
        "Sữa tươi    1 l    35000    35000",
        f"Tạm tính: {total}",
        "Thuế: 0",
        f"Tổng cộng: {total}",
    ]
    for i, line in enumerate(lines):
        draw.text((45 + n, 32 + 79 * i), line, fill="black", font=font)
    if blur:
        image = image.filter(ImageFilter.GaussianBlur(10))
    buf = io.BytesIO()
    image.save(buf, format=fmt, resolution=200)
    return buf.getvalue(), lines, truth


def test_parse():
    result = candidates([dict(text="Cà phê 1,5 kg 100.000 150.000", confidence=42)])
    assert result["rows"][0]["quantity"] == "1.5"
    assert result["rows"][0]["amountVnd"] == 150000
    unknown = candidates([dict(text="Sữa tươi 11! 35000 35000", confidence=90)])
    assert not unknown["rows"] and "UNPARSED_ROW" in unknown["warnings"]
    assert "LOW_CONFIDENCE" in result["warnings"]
    assert "INCOMPLETE" in result["warnings"]


@pytest.fixture
def send(tmp_path, monkeypatch):
    monkeypatch.setenv("AI_SERVICE_TOKEN", "fixture")
    monkeypatch.setenv("OCR_ROOT", str(tmp_path))
    monkeypatch.setenv("AI_OCR", "true")

    def post(raw, auth=headers, **extra):
        key = str(uuid4())
        (tmp_path / key).write_bytes(raw)
        body = dict(jobId=key, sha256=hashlib.sha256(raw).hexdigest())
        return client.post(url, headers=auth, json=body | extra)
    return post


def test_invalid(send):
    assert send(b"x", auth={}).status_code == 401
    assert send(b"x", jobId="../x").status_code == 422
    assert send(b"x", sha256="0" * 64).status_code == 409
    assert send(b"fake").status_code == 422
    assert send(b"%PDF-1.6 /JavaScript").status_code == 422
    assert send(b"x" * (10 * 1024**2 + 1)).status_code == 413
    buf = io.BytesIO()
    Image.new("RGB", (64, 64)).save(buf, "PDF", save_all=True,
                                    append_images=[Image.new("RGB", (64, 64)) for _ in range(10)])
    assert send(buf.getvalue()).status_code == 422


@engine
@pytest.mark.parametrize("fmt", ["PNG", "JPEG", "PDF"])
def test_read(send, fmt):
    raw, _, expected = invoice(fmt=fmt)
    res = send(raw)
    assert res.status_code == 200, res.text
    data = res.json()
    assert data["lines"][0]["page"] == 1
    assert len(data["lines"][0]["box"]) == 4
    assert data["candidates"]["total"] == expected["total"], data
    assert data["candidates"]["rows"], data


@engine
def test_blur():
    result = recognize(invoice(blur=True)[0], "vie+eng")
    assert result["candidates"]["warnings"]
