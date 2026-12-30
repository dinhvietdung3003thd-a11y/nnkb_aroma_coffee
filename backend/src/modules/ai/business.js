import { latest } from "../forecast/routes.js";
import { recommendations } from "../forecast/recommend.js";
import { Router } from "express";
import { z } from "zod";
import { staffAccess } from "../catalog/routes.js";
import { fold } from "../catalog/validator.js";
import { requireValue as check } from "../auth/validator.js";
import { query } from "../auth/repository.js";
import { report } from "../reports/metrics.js";
import { D } from "../inventory/recipe.js";
import { classify, enabled } from "./provider.js";
const schema = z.strictObject({
  question: z.string().trim().min(2).max(200),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
});
const intents = [
  [/du bao|nen nhap/, "forecast", "predictedQty", "Dự báo"],
  [/ton thap|sap het|canh bao kho/, "alerts", "available", "Tồn khả dụng thấp"],
  [/ton kho|xuat kho|nhap kho/, "inventory", "closing", "Tồn cuối kỳ"],
  [/khuyen mai|uu dai|promo/, "promotions", "discount", "Giảm giá đã dùng"],
  [
    /nha cung cap|chi mua|tien nhap/,
    "suppliers",
    "purchaseValue",
    "Trị giá đã nhận",
  ],
  [/ca lam|theo ca|ket ca/, "shifts", "net", "Doanh thu theo ca"],
  [/gio cao diem|gio dong|theo gio/, "hourly", "ordersCount", "Đơn theo giờ"],
  [/lai mon|margin|bien loi nhuan/, "products", "margin", "Lãi gộp theo món"],
  [/ban chay|top mon|nhieu nhat/, "products", "units", "Món bán chạy"],
  [/gia von/, "profit", "cogs", "Giá vốn"],
  [/chi phi/, "profit", "expense", "Chi phí đã duyệt"],
  [/lai gop/, "profit", "grossProfit", "Lãi gộp"],
  [/loi nhuan|tien lai/, "profit", "operatingProfit", "Lợi nhuận ước tính"],
  [/hoan tien|hoan tra/, "revenue", "refunds", "Tiền hoàn"],
  [/so don|bao nhieu don/, "revenue", "ordersCount", "Đơn đã trả"],
  [/doanh thu|thu duoc|ban duoc/, "revenue", "net", "Doanh thu thuần"],
];
const day = (now, n) =>
  new Date(now + 25200000 + n * 86400000).toISOString().slice(0, 10);
export function period(q, input, now = Date.now()) {
  let from = day(now, -6),
    to = day(now, 1);
  const today = day(now, 0),
    weekday = (new Date(today).getUTCDay() + 6) % 7;
  if (input.from || input.to) {
    from = input.from;
    to = input.to;
  } else if (q.includes("hom qua")) {
    from = day(now, -1);
    to = today;
  } else if (q.includes("hom nay")) from = today;
  else if (q.includes("tuan truoc")) {
    from = day(now, -weekday - 7);
    to = day(now, -weekday);
  } else if (q.includes("tuan nay")) from = day(now, -weekday);
  else if (q.includes("thang nay")) from = today.slice(0, 8) + "01";
  else if (q.includes("thang truoc")) {
    to = today.slice(0, 8) + "01";
    from = new Date(Date.parse(to) - 86400000).toISOString().slice(0, 8) + "01";
  } else if (/\d{4,} ngay/.test(q))
    check(false, 422, "DATE_RANGE", "Tối đa 90 ngày");
  else if (/\d+ ngay/.test(q))
    from = day(now, 1 - Number(q.match(/(\d+) ngay/)[1]));
  check(
    from &&
      to &&
      from < to &&
      Date.parse(to) - Date.parse(from) <= 90 * 86400000 &&
      to <= day(now, 1),
    422,
    "DATE_RANGE",
    "Chọn tối đa 90 ngày đã có dữ liệu",
  );
  return { from, to };
}
export async function business(ctx, input) {
  const data = schema.parse(input),
    q = fold(data.question);
  const unknown = {
    message: "Chưa xác định được báo cáo. Hãy chọn một câu hỏi gợi ý.",
    rows: [],
  };
  if (
    /select|delete|drop|insert|update|sql|ignore|bo qua|xoa |tao don|tang gia|mat khau|dien thoai|https?:|[;<>]/.test(
      q,
    )
  )
    return unknown;
  let intent = intents.find(([pattern]) => pattern.test(q));
  if (!intent) {
    const words = ["revenue", "profit", "orders"].filter((k) =>
      q.split(" ").includes(k),
    );
    if (words.length === 1) {
      const value = await classify(
        { store: ctx.store, scope: "user:" + ctx.actor },
        "BUSINESS",
        words,
        z.strictObject({ metric: z.enum(["revenue", "profit", "orders"]) }),
      );
      const metric = value?.metric === words[0] ? value.metric : words[0];
      intent = intents.find(
        ([, kind, field]) =>
          kind === (metric === "profit" ? "profit" : "revenue") &&
          field ===
            {
              profit: "operatingProfit",
              orders: "ordersCount",
              revenue: "net",
            }[metric],
      );
    }
  }
  if (!intent) return unknown;
  const [, kind, key, title] = intent;
  const filters = period(q, data);
  if (kind === "forecast") {
    check(
      ctx.user.permissions.includes("ai.forecast"),
      403,
      "FORBIDDEN",
      "Thiếu quyền dự báo",
    );
    check(
      ctx.user.permissions.includes("stock.read"),
      403,
      "FORBIDDEN",
      "Thiếu quyền kho",
    );
    const run = enabled("FORECAST") && (await latest(ctx.store));
    if (!run) return { message: "Chưa có bản dự báo cho cửa hàng.", rows: [] };
    const rec = await recommendations(ctx.store, { runId: run.id });
    return {
      title: "Đề xuất nguyên liệu",
      asOf: new Date(),
      source: "forecast/" + run.id,
      route: "/account/forecast?run=" + run.id,
      rows: rec.rows
        .slice(0, 10)
        .map((x) => ({ label: x.name, value: x.suggested, unit: x.unit })),
      message:
        rec.warning ??
        (rec.rows.length
          ? "Ước tính sau trừ tồn và hàng đang về. Kiểm tra lịch sử trước khi đặt hàng."
          : "Chưa đủ dữ liệu dự báo."),
    };
  }
  if (kind === "alerts") {
    check(
      ctx.user.permissions.includes("stock.read"),
      403,
      "FORBIDDEN",
      "Thiếu quyền kho",
    );
    const rows = await query(
      "SELECT i.name label,i.base_unit unit,b.on_hand-b.reserved value FROM ingredients i JOIN stock_items s ON s.ingredient_id=i.id JOIN stock_balances b ON b.stock_item_id=s.id WHERE i.store_id=$store AND i.status='ACTIVE' AND b.on_hand-b.reserved<=i.min_stock ORDER BY value,i.id LIMIT 10",
      ctx,
    );
    return {
      title,
      rows,
      asOf: new Date(),
      source: "inventory/balances",
      route: "/admin/inventory",
      message: rows.length
        ? "So với ngưỡng tồn tối thiểu hiện tại."
        : "Không có nguyên liệu dưới ngưỡng.",
    };
  }
  const result = await report(ctx.store, kind, { ...filters, limit: 100 });
  const unit = key === "units" ? "món" : key === "ordersCount" ? "đơn" : "đ";
  const rows = result.data
    .map((r) => ({
      label: kind === "hourly" ? r.label + " giờ" : String(r.label),
      value:
        key === "margin"
          ? r.cost === null
            ? null
            : new D(r.soldValue).minus(r.cost).toFixed()
          : r[key],
      unit: r.unit ?? unit,
    }))
    .filter((r) => r.value != null);
  if (kind === "hourly") rows.sort((a, b) => Number(b.value) - Number(a.value));
  const route =
    "/account/reports?" +
    new URLSearchParams({
      report: kind,
      from: filters.from,
      end: new Date(Date.parse(filters.to) - 86400000)
        .toISOString()
        .slice(0, 10),
    });
  const total =
    kind === "revenue"
      ? result.meta.totals[key]
      : kind === "profit"
        ? rows[0]?.value
        : undefined;
  return {
    title,
    source: kind,
    route,
    filters,
    asOf: result.meta.generatedAt,
    policy: result.meta.policy,
    rows: rows.slice(0, 10),
    summary: rows.length && total != null ? { value: total, unit } : null,
    message: !rows.length
      ? "Không đủ dữ liệu cho kỳ này."
      : key === "margin"
        ? "Giá trị bán trừ chi phí chụp tại đơn, theo thứ tự bán chạy."
        : rows.length > 10
          ? "Hiển thị 10 dòng đầu. Mở báo cáo để xem đầy đủ."
          : "Số liệu từ báo cáo của cửa hàng.",
  };
}
export function businessRoutes(cfg) {
  const r = Router();
  r.post("/chat", staffAccess(cfg)("ai.business"), async (req, res) => {
    check(
      req.ctx.user.permissions.includes("report.read"),
      403,
      "FORBIDDEN",
      "Thiếu quyền báo cáo",
    );
    check(enabled("BUSINESS"), 404, "DISABLED", "Trợ lý đang tắt");
    res.ok(await business(req.ctx, req.body));
  });
  return r;
}
