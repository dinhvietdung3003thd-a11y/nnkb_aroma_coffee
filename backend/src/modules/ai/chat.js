import { createHash } from "node:crypto";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { one, query, transaction } from "../auth/repository.js";
import { id, requireValue as check, ApiError } from "../auth/validator.js";
import { lastId } from "../orders/events.js";
import { fold } from "../catalog/validator.js";
import { found } from "../catalog/service.js";
import { guest } from "../public/session.js";
import { owned } from "../public/orders.js";
import { detail } from "../public/routes.js";
import { snapshots } from "../search/snapshot.js";
import { enabled } from "./provider.js";
import { natural, parse } from "./natural.js";

const input = z.strictObject({
  query: z.string().trim().min(1).max(128),
  budget: z.number().int().positive().max(100000000).optional(),
  orderToken: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  cart: z
    .array(
      z.object({ productId: id, qty: z.number().int().positive().max(100) }),
    )
    .max(100)
    .optional(),
});
const clarify = "Bạn muốn tìm món gì? Thử nhập tên món hoặc khoảng giá.";
const unknown =
  "Quầy chưa đủ thông tin để xác nhận. Bạn hãy hỏi nhân viên về thành phần, dị ứng hoặc cách pha trước khi gọi món.";
export async function answer(ctx, body, cfg, bearer) {
  const { query: text, budget, orderToken, cart } = input.parse(body);
  const q = fold(text);
  const plain = (message, tool = "clarify") => ({ message, tool, cards: [] });
  if (parse(text).clarification && !/di ung|caffeine/.test(q))
    return plain(clarify);
  if (
    /di ung|caffeine|cafein|an toan|it ngot|khong duong|it duong|nhiet do|nong|lanh|combo/.test(
      q,
    )
  )
    return plain(unknown);
  if (/don cua toi|trang thai don|don hang/.test(q)) {
    if (!orderToken || !bearer)
      return plain(
        "Bạn cần xác nhận bàn và chọn đơn của mình trong mục Theo dõi đơn.",
      );
    const order = await transaction(async (t) =>
      owned(t, await guest(t, cfg, ctx.store, bearer), orderToken),
    );
    return {
      ...plain("Trạng thái đơn gần nhất của bạn", "getMyOrderStatus"),
      status: order.status,
    };
  }
  if (/gio hang|gio cua toi/.test(q))
    return {
      ...plain("Giỏ hiện tại trên thiết bị của bạn", "getCurrentCart"),
      quantity: (cart ?? []).reduce((s, x) => s + x.qty, 0),
    };
  const clean = q
    .replace(
      /\b(thanh phan|gom nhung gi|bao nhieu tien|con khong|co khong|gia bao nhieu)\b/g,
      " ",
    )
    .trim();
  if (!clean) return plain(unknown);
  const { data, meta } = await natural(
    ctx,
    {
      query: clean,
      limit: 6,
      filters: budget ? { maxPrice: budget } : undefined,
    },
    "CHAT",
  );
  if (meta.clarification) return plain(clarify);
  const f = meta.appliedFilters;
  const cards = await transaction((t) => hydrateCards(t, ctx, data, f));
  return response(cards);
}
export async function hydrateCards(t, ctx, data, f) {
  const rows = await snapshots(
    ctx.store,
    data.map((x) => x.productId),
    t,
  );
  const cards = [];
  for (const x of data) {
    const d = rows.find((r) => r.document.product_id === x.productId)?.document;
    if (!d?.active || !d.variants.some((v) => v.variant_id !== "base"))
      continue;
    if (
      f.excludeIngredientIds &&
      (!d.ingredient_ids.length ||
        d.ingredient_ids.some((i) => f.excludeIngredientIds.includes(i)))
    )
      continue;
    const p = await detail(t, ctx.store, d.code);
    const sizes = p.variants.filter(
      (v) =>
        v.price >= (f.minPrice ?? 0) &&
        v.price <= (f.maxPrice ?? Infinity) &&
        (!f.available || v.available === (f.available === "true")),
    );
    if (!sizes.length) continue;
    const best = sizes.sort((a, b) => a.price - b.price)[0];
    cards.push({
      productId: p.productId,
      slug: p.slug,
      name: p.productName,
      price: best.price,
      size: best.label,
      available: best.available,
      version: d.source_version,
      asOf: new Date(),
      ingredients: d.ingredient_ids.length ? d.ingredient_names : [],
      reason: best.available ? "Còn hàng theo lựa chọn của bạn" : "Tạm hết",
      preview: best.available ? { variantId: best.id, qty: 1 } : null,
    });
    if (cards.length === 3) break;
  }
  return cards;
}
function response(cards) {
  return {
    message: cards.length
      ? "Quầy tìm thấy các món sau. Giá theo kích cỡ, chưa gồm topping."
      : "Chưa tìm được món phù hợp. Bạn thử tên khác hoặc xem thực đơn nhé.",
    tool: "searchProducts",
    cards,
  };
}

export function purgeChats() {
  const timer = setInterval(
    () =>
      query(
        "DELETE FROM ai_conversations WHERE expires_at<=UTC_TIMESTAMP() ORDER BY expires_at LIMIT 200",
      ).catch(() => console.error("ai.retention.failed")),
    60000,
  );
  timer.unref();
  return () => clearInterval(timer);
}
export function chatRoutes(cfg) {
  const r = Router();
  r.use((_req, res, next) => {
    res.ok = (data) => res.json({ data, meta: res.locals.meta });
    next();
  });
  r.get("/features", (_req, res) =>
    res.ok({
      forecast: enabled("FORECAST"),
      ocr: enabled("OCR"),
      business: enabled("BUSINESS"),
      chat: enabled("CHAT"),
      natural: enabled("NL_SEARCH"),
    }),
  );
  r.use(
    rateLimit({
      windowMs: 60000,
      limit: 30,
      handler: () => {
        throw new ApiError(429, "RATE_LIMIT", "Thử lại sau");
      },
    }),
  );
  r.use(async (req, res, next) => {
    check(enabled("CHAT"), 404, "DISABLED", "Tư vấn đang tắt");
    const key = z.uuid().parse(req.get("X-Chat-Session"));
    const store = await one(
      "SELECT id FROM stores WHERE code=$code AND status='ACTIVE'",
      { code: cfg.STORE_CODE },
    );
    found(store);
    req.chat = {
      store: store.id,
      scope: createHash("sha256").update(key).digest("hex"),
    };
    res.set("Cache-Control", "no-store");
    next();
  });
  const condition =
    "store_id=$store AND guest_scope=$scope AND purpose='menu' AND expires_at>UTC_TIMESTAMP()";
  r.post("/chat", async (req, res) => {
    const ctx = req.chat;
    const result = await answer(ctx, req.body, cfg, req.get("X-Table-Token"));
    const ids = await transaction(async (t) => {
      await query(
        "DELETE FROM ai_conversations WHERE expires_at<=UTC_TIMESTAMP() AND store_id=$store AND guest_scope=$scope",
        ctx,
        t,
      );
      await query(
        "INSERT INTO ai_conversations(store_id,guest_scope,purpose,expires_at) VALUES($store,$scope,'menu',UTC_TIMESTAMP()+INTERVAL 2 HOUR) ON DUPLICATE KEY UPDATE id=id",
        ctx,
        t,
      );
      const c = await one(
        "SELECT id FROM ai_conversations WHERE " + condition + " FOR UPDATE",
        ctx,
        t,
      );
      found(c);
      await query(
        "INSERT INTO ai_messages(store_id,conversation_id,role,redacted_content,tool_refs_json,model_version) VALUES($store,$id,'assistant',$message,$refs,'menu-v1')",
        {
          store: ctx.store,
          id: c.id,
          message: result.message,
          refs: JSON.stringify({
            tool: result.tool,
            products: result.cards.map((x) => x.productId),
          }),
        },
        t,
      );
      return { messageId: await lastId(t), conversationId: c.id };
    });
    res.ok({ ...ids, ...result });
  });
  r.get("/conversations/:id", async (req, res) => {
    const b = { ...req.chat, id: id.parse(req.params.id) };
    found(
      await one(
        "SELECT id FROM ai_conversations WHERE " + condition + " AND id=$id",
        b,
      ),
    );
    res.ok(
      await query(
        "SELECT id,redacted_content message,tool_refs_json refs,feedback,created_at createdAt FROM ai_messages WHERE store_id=$store AND conversation_id=$id ORDER BY id DESC LIMIT 30",
        b,
      ),
    );
  });
  r.post("/feedback", async (req, res) => {
    const b = {
      ...req.chat,
      ...z
        .strictObject({
          messageId: id,
          feedback: z.enum(["helpful", "unhelpful"]),
        })
        .parse(req.body),
    };
    await transaction(async (t) => {
      found(
        await one(
          "SELECT id FROM ai_messages WHERE store_id=$store AND id=$messageId AND conversation_id IN (SELECT id FROM ai_conversations WHERE " +
            condition +
            ") FOR UPDATE",
          b,
          t,
        ),
      );
      await query(
        "UPDATE ai_messages SET feedback=$feedback WHERE id=$messageId AND store_id=$store",
        b,
        t,
      );
    });
    res.ok({ saved: true });
  });
  return r;
}
