import assert from "node:assert/strict";
import { fields, evaluate, propose } from "../src/modules/ocr/review.js";
const master = {
  ingredients: [
    { id: "1", name: "Cà phê rang", code: "CF", unit: "g", stock: "5" },
  ],
  suppliers: [{ id: "2", name: "Nông trại Mẫu", code: "NCC" }],
  conversions: [],
};
const candidate = {
  supplierName: "nong trai mau",
  invoiceDate: "2026-10-15",
  invoiceNumber: "HD1",
  currency: "VND",
  subtotal: 150000,
  tax: 15000,
  total: 165000,
  rows: [
    {
      description: "Ca pherang",
      quantity: "1,5",
      unit: "kg",
      unitPriceVnd: 100000,
      amountVnd: 150000,
    },
  ],
};
const doc = fields.parse(propose(candidate, master));
assert.equal(doc.supplierId, "2");
assert.deepEqual(evaluate(doc, master), {
  issues: [],
  lines: [{ stockItemId: "5", qty: "1500", unitPrice: "100" }],
});
for (let total = 165001; total < 165101; total++)
  assert(evaluate({ ...doc, total }, master).issues.length);
for (const unit of ["l", "ml", "hộp", "constructor"])
  assert(
    evaluate({ ...doc, rows: [{ ...doc.rows[0], unit }] }, master).issues
      .length,
  );
master.conversions.push({
  ingredient: "1",
  unit: "hộp",
  base: "g",
  factor: "500",
});
assert.equal(
  evaluate({ ...doc, rows: [{ ...doc.rows[0], unit: "hộp" }] }, master).lines[0]
    .qty,
  "750",
);
console.log("Normalization, matching, conversions, 100/100 mismatches flagged");
