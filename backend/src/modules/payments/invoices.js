import PDFDocument from "pdfkit";
import { createRequire } from "node:module";
import { z } from "zod";
import { one, query } from "../auth/repository.js";
import { id } from "../auth/validator.js";
import { found } from "../catalog/service.js";
const font = createRequire(import.meta.url).resolve(
  "dejavu-fonts-ttf/ttf/DejaVuSans.ttf",
);
const currency = (n) => Number(n).toLocaleString("vi-VN") + " ₫";
export function receipt(row, width) {
  const s = row.snapshot;
  const paper = (width * 72) / 25.4;
  const lines = [
    [s.shop.name, 12],
    ["HÓA ĐƠN NỘI BỘ", 10],
    [row.code, 7],
    [
      new Date(row.issuedAt).toLocaleString("vi-VN", {
        timeZone: "Asia/Ho_Chi_Minh",
      }),
      8,
    ],
    [s.orderCode, 7],
  ];
  for (const line of s.items) {
    const item = line.snapshot;
    lines.push(
      [item.name + " · " + item.label, 9],
      [
        [
          ...Object.values(item.options).flat(),
          ...item.toppings.map((t) => t.qty + " × " + t.name),
        ].join(", "),
        8,
      ],
      [
        (line.qty === null
          ? "Phân bổ"
          : line.qty + " × " + currency(item.unitPrice)) +
          "    " +
          currency(line.amount),
        8,
      ],
    );
  }
  lines.push(
    ["Tổng " + currency(row.total), 10],
    ...s.payments.map((p) => [p.provider + " · " + currency(p.amount), 8]),
    ["Cảm ơn quý khách", 9],
  );
  const doc = new PDFDocument({
    autoFirstPage: false,
    info: { CreationDate: new Date(row.issuedAt), Title: row.code },
  });
  doc.font(font);
  const opts = { width: paper - 20, align: "center" };
  const content = lines.filter(([v]) => v);
  const height = content.reduce(
    (n, [text, size]) => n + doc.fontSize(size).heightOfString(text, opts) + 6,
    28,
  );
  doc.addPage({ size: [paper, Math.min(height, 14000)], margin: 10 });
  for (const [text, size] of content) {
    doc.fontSize(size).text(text, opts);
    doc.y += 6;
  }
  doc.end();
  return doc;
}
export function invoices(r, access) {
  const fields =
    "id,bill_id billId,invoice_no code,total_vnd total,issued_at issuedAt,status";
  async function detail(req) {
    const row = await one(
      "SELECT " +
        fields +
        ",snapshot_json snapshot FROM invoices WHERE store_id=$store AND id=$key",
      { store: req.ctx.store, key: id.parse(req.params.id) },
    );
    found(row);
    return row;
  }
  r.get("/invoices", access("invoice.read"), async (req, res) => {
    const f = z
      .strictObject({
        before: id.optional(),
        code: z.string().max(48).optional(),
      })
      .parse(req.query);
    res.ok(
      await query(
        "SELECT " +
          fields +
          " FROM invoices WHERE store_id=$store" +
          (f.before ? " AND id<$before" : "") +
          (f.code ? " AND LOCATE($code,invoice_no)>0" : "") +
          " ORDER BY id DESC LIMIT 50",
        { store: req.ctx.store, ...f },
      ),
    );
  });
  r.get("/invoices/:id", access("invoice.read"), async (req, res) =>
    res.ok(await detail(req)),
  );
  r.get(
    "/invoices/:id/pdf",
    access("invoice.print"),
    async (req, res, next) => {
      const width = z.enum(["58", "80"]).default("80").parse(req.query.width);
      const row = await detail(req);
      const doc = receipt(row, Number(width));
      res
        .type("application/pdf")
        .set(
          "Content-Disposition",
          'inline; filename="aroma-' + row.id + '.pdf"',
        );
      doc.on("error", next).pipe(res);
    },
  );
}
