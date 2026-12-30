"""Aggregate metrics over synthetic invoices only. Run in the OCR container."""
from test_ocr import invoice, recognize


def distance(left, right):
    previous = list(range(len(right) + 1))
    for i, a in enumerate(left, 1):
        row = [i]
        for j, b in enumerate(right, 1):
            row.append(min(row[-1] + 1, previous[j] + 1, previous[j-1] + (a != b)))
        previous = row
    return previous[-1]


def evaluate(language):
    structured = numeric = 0
    chars = words = char_errors = word_errors = fields = hits = rows = matched = 0
    for n in range(1, 31):
        raw, truth, expected = invoice(n, ("PNG", "JPEG", "PDF")[n % 3])
        result = recognize(raw, language)
        data = result["candidates"]
        target = " ".join(" ".join(truth).split())
        actual = " ".join(" ".join(l["text"] for l in result["lines"]).split())
        chars += len(target)
        words += len(target.split())
        char_errors += distance(target, actual)
        word_errors += distance(target.split(), actual.split())
        fields += len(expected)
        hits += sum(data[key] == value for key, value in expected.items())
        for line in truth[4:6]:
            rows += 1
            name, qty, unit, price, total = " ".join(line.split()).rsplit(" ", 4)
            for row in data["rows"]:
                if (qty, int(price), int(total)) == (row["quantity"], row["unitPriceVnd"], row["amountVnd"]):
                    numeric += 1
                    if row["unit"] == unit and row["description"].replace(" ", "") == name.replace(" ", ""):
                        structured += 1
                    break
            matched += any(" ".join(r["rawText"].split()) == " ".join(line.split())
                           for r in data["rows"])
    print(language, dict(cer=char_errors/chars, wer=word_errors/words,
                         exact=hits/fields, rowExact=matched/rows, rowStructured=structured/rows, rowNumeric=numeric/rows, rows=rows, fields=fields), flush=True)


if __name__ == "__main__":
    for language in ("vie", "vie+eng"):
        evaluate(language)
