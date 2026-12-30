import { z } from "zod";
import { one, query } from "../auth/repository.js";
import { fold } from "../catalog/validator.js";
import { criteria, searchProducts } from "../search/search.js";
import { classify } from "./provider.js";
export const naturalBody = z.strictObject({
  query: z.string().trim().min(1).max(128),
  limit: z.number().int().min(1).max(50).default(10),
  page: z.number().int().min(1).max(100).default(1),
  filters: criteria.optional(),
});
const ask = "Bạn cho biết rõ hơn loại món và khoảng giá bằng đồng nhé.";
const map = {
  tea: "tra",
  coffee: "ca phe",
  cake: "banh",
  fruit: "trai cay",
  milk: "sua",
};
const suggestion = z.strictObject({
  topic: z.enum(Object.keys(map)).nullable(),
});
const amount = (s) => {
  const n = parseInt(s, 10);
  return n < 1000 || /k|nghin|ngan/.test(s) ? n * 1000 : n;
};
export function parse(text, ui = {}) {
  let q = fold(text)
    .replace(/[.,](?=\d{3}\b)/g, "")
    .replace(/[,?!]/g, " ");
  if (
    /bo qua|ignore|system prompt|select .* from|<script|xoa don|chuyen tien|mat khau|api key|huong dan truoc|thanh toan|https?:/.test(
      q,
    )
  )
    return { clarification: ask };
  if (/^[a-z_-]+\d{2,}$/i.test(q)) return { ...ui, q };
  const f = { ...ui, available: ui.available ?? "true" };
  const amounts = [...q.matchAll(/\b\d+\s*(?:k|nghin|ngan|vnd|d\b|đ)?/g)];
  if (amounts.length > 2 || amounts.some((m) => amount(m[0]) > 100000000))
    return { clarification: ask };
  let min = 0,
    max = Infinity;
  if (amounts.length === 2) {
    const [a, b] = amounts;
    const between = q.slice(a.index + a[0].length, b.index).trim();
    if (!/^(den|toi|[-–—]|va|va duoi|duoi)$/.test(between))
      return { clarification: ask };
    min = amount(a[0]) + Number(/\btren\s*$/.test(q.slice(0, a.index)));
    max = amount(b[0]) - Number(between.includes("duoi"));
  } else if (amounts.length) {
    const n = amount(amounts[0][0]);
    if (
      /\b(tu|tren|hon|it nhat|toi thieu)\b/.test(q) &&
      !/re hon|nho hon/.test(q) &&
      !q.includes("khong hon")
    )
      min = n + Number(/\b(tren|hon)\b/.test(q));
    else max = n - Number(/\b(duoi|re hon|nho hon)\b/.test(q));
  }
  if (min) f.minPrice = Math.max(ui.minPrice ?? 0, min);
  if (isFinite(max)) f.maxPrice = Math.min(ui.maxPrice ?? Infinity, max);
  if ((f.minPrice ?? 0) > (f.maxPrice ?? Infinity))
    return { clarification: ask };
  q = q
    .replace(/\b\d+\s*(?:k|nghin|ngan|vnd|d\b)?/g, " ")
    .replace(/[-–—]/g, " ");
  const noCoffee = /\b(khong|tru|bo)(?: co| chua| dung)? (ca phe|coffee)\b/;
  if (noCoffee.test(q)) {
    f.noCoffee = true;
    q = q.replace(noCoffee, " ");
  }
  if (
    /\b(khong (co |chua |dung )?|tru )/.test(
      q.replace("khong qua", "").replace("khong hon", ""),
    )
  )
    return { clarification: ask };
  if (!ui.sort || ui.sort === "relevance") {
    if (/re nhat|tang dan|gia thap/.test(q)) f.sort = "priceAsc";
    if (/dat nhat|giam dan|gia cao/.test(q)) f.sort = "priceDesc";
    if (q.includes("moi nhat")) f.sort = "newest";
  }
  if (q.includes("het hang")) {
    if (ui.available === "true") return { clarification: ask };
    f.available = "false";
  }
  const tag = q.match(/#([a-z_]+)/)?.[1];
  if (tag && ui.tag && ui.tag !== tag) return { clarification: ask };
  if (tag) f.tag = tag;
  f.q = fold(
    q
      .replace(/#\w+/g, " ")
      .replace(
        /\b(goi y|toi muon|cho minh|cho toi|tim|do uong|thuc uong|mon|gia thap|gia cao|gia|re hon|nho hon|tu|den|toi da|toi thieu|toi|tren|duoi|khong qua|khong hon|it nhat|ngan sach|tam|khoang|va|con hang|het hang|re nhat|dat nhat|tang dan|giam dan|moi nhat|nhe|dong|uong|co gi|nao)\b/g,
        " ",
      ),
  );
  return f;
}
export async function natural(ctx, body, feature = "NL_SEARCH", elastic) {
  const { query: text, limit, page, filters } = naturalBody.parse(body);
  const f = parse(text, filters);
  const clarify = () => ({
    data: [],
    meta: { clarification: ask, total: 0, limit, page },
  });
  if (f.clarification) return clarify();
  const { noCoffee, ...raw } = f;
  const resolved = criteria.parse({ ...raw, limit, page });
  if (noCoffee) {
    const ids = await query(
      "SELECT id FROM ingredients WHERE store_id=$store AND (code='CF' OR name LIKE '%ca phe%' OR name LIKE '%coffee%') LIMIT 101",
      { store: ctx.store },
    );
    if (!ids.length || ids.length > 100) return clarify();
    resolved.excludeIngredientIds = ids.map((i) => i.id);
  }
  if (resolved.q && !/^[a-z_-]+\d+$/i.test(resolved.q)) {
    const category = await one(
      "SELECT id FROM categories WHERE store_id=$store AND status='ACTIVE' AND deleted_at IS NULL AND name=$name",
      { store: ctx.store, name: resolved.q },
    );
    if (category) {
      if (resolved.category && resolved.category !== category.id)
        return clarify();
      resolved.category = category.id;
      resolved.q = "";
    } else {
      const tokens = Object.keys(map).filter(
        (key) => resolved.q.includes(map[key]) || resolved.q.includes(key),
      );
      if (tokens.length && tokens.some((key) => resolved.q.includes(key))) {
        const choice = await classify(ctx, feature, tokens, suggestion);
        if (choice?.topic && tokens.includes(choice.topic))
          resolved.q = resolved.q.replace(
            new RegExp("\\b" + choice.topic + "\\b", "g"),
            map[choice.topic],
          );
      }
    }
  }
  return searchProducts(ctx.store, resolved, elastic, true);
}
