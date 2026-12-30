import re
import unicodedata
from datetime import datetime

PRICE = r"(?:\d{1,3}(?:[.,]\d{3}){1,4}|\d{1,13})"
ROW = re.compile(
    rf"(.+?)\s+(\d{{1,8}}(?:[.,]\d{{1,6}})?)\s*([a-zA-ZÀ-ỹ]+)\s+({PRICE})\s+({PRICE})$"
)


def money(value):
    return int(value.replace(".", "").replace(",", ""))


def candidates(lines):
    result = dict(supplierName=None, invoiceNumber=None, invoiceDate=None, currency="VND",
                  rows=[], subtotal=None, tax=None, total=None, warnings=[])
    for i, line in enumerate(lines):
        s = line["text"].strip()
        key = unicodedata.normalize("NFD", s.lower()).replace("đ", "d")
        key = "".join(ch for ch in key if not unicodedata.combining(ch))
        if re.match(r"^(nha cung cap|don vi ban hang|supplier)\s*:", key):
            result["supplierName"] = s.split(":", 1)[1].strip()
        elif re.match(r"^(so hoa don|so hd|invoice no|so)\s*:", key):
            result["invoiceNumber"] = s.split(":", 1)[1].strip()
        elif key.startswith(("ngay", "date")):
            found = re.search(r"\b\d{1,2}/\d{1,2}/\d{4}\b", key)
            if found:
                try:
                    result["invoiceDate"] = datetime.strptime(found[0], "%d/%m/%Y").date().isoformat()
                except ValueError:
                    result["warnings"].append("INVALID_DATE")
        elif (match := ROW.fullmatch(s)):
            name, qty, unit, price, amount = match.groups()
            if unit.lower() not in ("kg","g","gam","ml","l","lít","lit","hộp","chai","túi","bao","thùng","pcs","cái"):
                result["warnings"].append("UNKNOWN_UNIT")
            result["rows"].append(dict(
                rawText=s, lineIndex=i, ingredientCandidateId=None, description=name,
                quantity=qty.replace(",", "."), unit=unit.lower(),
                unitPriceVnd=money(price), amountVnd=money(amount), confidence=line["confidence"],
            ))
        else:
            if re.search(r"\d+[^\s]*\s+[\d.,]+\s+[\d.,]+$",key):
                result["warnings"].append("UNPARSED_ROW")
            amount = re.search(rf"(?<![\d.,])({PRICE})(?:\s*(?:vnd|d))?$", key)
            if amount:
                for field, labels in [
                    ("subtotal", ("tam tinh", "cong tien hang", "subtotal")),
                    ("tax", ("thue", "vat")),
                    ("total", ("tong", "thanh toan", "total")),
                ]:
                    if key.startswith(labels):
                        result[field] = money(amount[1])
                        break
    if not result["rows"] or any(result[k] is None for k in ("supplierName", "invoiceNumber", "invoiceDate", "total")):
        result["warnings"].append("INCOMPLETE")
    if not lines or any(l["confidence"] < 75 for l in lines):
        result["warnings"].append("LOW_CONFIDENCE")
    return result
