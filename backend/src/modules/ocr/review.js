import { z } from "zod";
import { one, query } from "../auth/repository.js";
import { id } from "../auth/validator.js";
import { fold } from "../catalog/validator.js";
import { D, units } from "../inventory/recipe.js";
const amount = z.number().int().nonnegative().max(9999999999999).nullable();
const label = z.string().trim().max(512);
export const fields = z.strictObject({
  supplierName: label.nullable(),
  supplierId: id.nullable(),
  invoiceNumber: label.max(128).nullable(),
  invoiceDate: z.iso.date().nullable(),
  currency: z.literal("VND"),
  subtotal: amount,
  tax: amount,
  total: amount,
  rows: z
    .array(
      z.strictObject({
        description: label,
        ingredientCandidateId: id.nullable(),
        unit: label.max(24),
        quantity: z.string().regex(/^\d{1,12}([.,]\d{1,6})?$/),
        unitPriceVnd: amount,
        amountVnd: amount,
      }),
    )
    .max(200),
});
export async function masters(t, store) {
  const suppliers = await query(
    "SELECT id,name,code FROM suppliers WHERE store_id=$store AND status='ACTIVE' ORDER BY name",
    { store },
    t,
  );
  const ingredients = await query(
    "SELECT i.id,i.name,i.code,i.base_unit unit,s.id stock FROM ingredients i JOIN stock_items s ON s.ingredient_id=i.id WHERE i.store_id=$store AND i.status='ACTIVE' ORDER BY i.name",
    { store },
    t,
  );
  const conversions = await query(
    "SELECT ingredient_id ingredient,from_unit unit,to_unit base,factor FROM unit_conversions WHERE store_id=$store",
    { store },
    t,
  );
  return { suppliers, ingredients, conversions };
}
function match(items, text) {
  const key = fold(text || "").replaceAll(" ", "");
  if (!key) return null;
  const found = items.filter((i) =>
    [i.name, i.code].some((v) => fold(v).replaceAll(" ", "") === key),
  );
  return found.length === 1 ? found[0].id : null;
}
export function propose(data, master) {
  const source = { ...data };
  delete source.warnings;
  return {
    ...source,
    supplierId: match(master.suppliers, data.supplierName),
    rows: data.rows.map(
      ({ description, unit, quantity, unitPriceVnd, amountVnd }) => ({
        description,
        unit,
        quantity,
        unitPriceVnd,
        amountVnd,
        ingredientCandidateId: match(master.ingredients, description),
      }),
    ),
  };
}
export function evaluate(doc, master) {
  const issues = [],
    lines = [],
    seen = new Set();
  if (!master.suppliers.some((s) => s.id === doc.supplierId))
    issues.push("Chọn nhà cung cấp");
  if (!doc.invoiceNumber?.trim() || !doc.invoiceDate)
    issues.push("Thiếu số hoặc ngày hóa đơn");
  if (!doc.rows.length) issues.push("Chưa có dòng hàng");
  let sum = new D(0);
  for (const [i, r] of doc.rows.entries()) {
    const warn = (msg) => issues.push("Dòng " + (i + 1) + " · " + msg);
    const qty = new D(r.quantity.replace(",", "."));
    const value = qty.times(r.unitPriceVnd ?? 0);
    if (
      !qty.gt(0) ||
      r.amountVnd === null ||
      r.unitPriceVnd === null ||
      !value.toDecimalPlaces(0, D.ROUND_HALF_UP).eq(r.amountVnd)
    )
      warn("Kiểm tra số lượng × đơn giá");
    sum = sum.plus(r.amountVnd ?? 0);
    const item = master.ingredients.find(
      (x) => x.id === r.ingredientCandidateId,
    );
    if (!item) {
      warn("Chọn nguyên liệu");
      continue;
    }
    if (seen.has(item.id)) warn("Trùng nguyên liệu");
    seen.add(item.id);
    const raw = fold(r.unit);
    const unit = { gam: "g", lit: "l", cai: "pcs" }[raw] ?? raw;
    const standard = Object.hasOwn(units, unit) ? units[unit] : null;
    const factor = standard
      ? standard[1] === item.unit
        ? standard[2]
        : null
      : master.conversions.find(
          (c) =>
            c.ingredient === item.id &&
            fold(c.unit) === raw &&
            c.base === item.unit,
        )?.factor;
    if (!factor) {
      warn("Đơn vị chưa có quy đổi hợp lệ");
      continue;
    }
    const base = qty.mul(factor),
      cost = new D(r.unitPriceVnd ?? 0).div(factor).toDecimalPlaces(6);
    if (
      base.decimalPlaces() > 6 ||
      base.gte(1e12) ||
      cost.gte(1e14) ||
      !base
        .times(cost)
        .toDecimalPlaces(0)
        .eq(r.amountVnd ?? 0)
    ) {
      warn("Không thể quy đổi chính xác");
      continue;
    }
    lines.push({
      stockItemId: item.stock,
      qty: base.toFixed(),
      unitPrice: cost.toFixed(),
    });
  }
  if (doc.subtotal === null || !sum.eq(doc.subtotal))
    issues.push("Tạm tính không khớp tổng các dòng");
  if (
    doc.tax === null ||
    doc.total === null ||
    !sum.plus(doc.tax ?? 0).eq(doc.total) ||
    !new D(doc.subtotal ?? 0).plus(doc.tax ?? 0).eq(doc.total)
  )
    issues.push("Tổng hóa đơn không khớp tạm tính và thuế");
  if (
    !lines
      .reduce(
        (total, line) => total.plus(new D(line.qty).mul(line.unitPrice)),
        new D(0),
      )
      .toDecimalPlaces(0)
      .eq(sum)
  )
    issues.push("Tổng quy đổi chưa khớp");
  return { issues, lines };
}
export async function validate(t, store, doc, master) {
  const result = evaluate(doc, master);
  if (
    doc.supplierId &&
    doc.invoiceNumber &&
    (await one(
      "SELECT id FROM purchase_orders WHERE store_id=$store AND supplier_id=$supplier AND invoice_ref=$invoice AND status<>'CANCELLED' LIMIT 1",
      { store, supplier: doc.supplierId, invoice: doc.invoiceNumber },
      t,
    ))
  )
    result.issues.push("Hóa đơn đã có trong đơn mua");
  return result;
}
