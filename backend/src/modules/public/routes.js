import { publicReads } from "./reads.js";
import { publicForms } from "./booking.js";
import { guestOrders } from "./orders.js";
import { guestAccess } from "./session.js";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { resolve } from "node:path";
import { z } from "zod";
import { one, query, transaction } from "../auth/repository.js";
import { ApiError } from "../auth/validator.js";
import { found } from "../catalog/service.js";
import { criteria, searchProducts } from "../search/search.js";
import { availability } from "../inventory/recipe.js";
const slug = z
  .string()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{1,48}$/);
const active =
  " FROM products p JOIN categories c ON c.id=p.category_id AND c.store_id=p.store_id WHERE p.store_id=$store AND p.code=$code AND p.status='ACTIVE' AND p.deleted_at IS NULL AND c.status='ACTIVE' AND c.deleted_at IS NULL";
const photo = (code) =>
  "/api/v1/public/products/" + code.toLowerCase() + "/image";
export async function detail(t, store, code) {
  const p = await one(
    "SELECT p.id productId,p.name productName,p.description,p.image_key IS NOT NULL hasImage,p.tags,p.allergen_json allergens,c.name category" +
      active,
    { store, code },
    t,
  );
  found(p);
  const bind = { store, id: p.productId };
  const variants = await query(
    "SELECT id,label,price_vnd price FROM product_variants WHERE product_id=$id AND store_id=$store AND status='ACTIVE' ORDER BY is_default DESC,id",
    bind,
    t,
  );
  found(variants.length);
  const options = await query(
    "SELECT name,min_select minSelect,max_select maxSelect,options_json choices FROM product_option_groups WHERE product_id=$id ORDER BY id",
    bind,
    t,
  );
  const toppings = await query(
    "SELECT t.id,t.name,t.price_vnd price,l.min_qty minQty,l.max_qty maxQty FROM product_toppings l JOIN toppings t ON t.id=l.topping_id WHERE l.product_id=$id AND t.store_id=$store AND t.status='ACTIVE' ORDER BY t.id",
    bind,
    t,
  );
  const required = toppings
    .filter((x) => x.minQty > 0)
    .map((x) => ({ toppingId: x.id, qty: x.minQty }));
  for (const variant of variants) {
    variant.price = Number(variant.price);
    variant.available =
      Number(await availability(t, store, variant.id, required)) > 0;
  }
  const { hasImage, ...item } = p;
  return {
    ...item,
    slug: code.toLowerCase(),
    image: hasImage ? photo(code) : null,
    variants,
    options,
    toppings: toppings.map((x) => ({ ...x, price: Number(x.price) })),
    available: variants.some((v) => v.available),
  };
}
export function publicRoutes(cfg) {
  const r = Router();
  const read = publicReads();
  r.use(
    rateLimit({
      windowMs: 60000,
      limit: 180,
      handler: () => {
        throw new ApiError(429, "RATE_LIMIT", "Thử lại sau");
      },
    }),
  );
  r.use(async (req, res, next) => {
    const store = await one(
      "SELECT id FROM stores WHERE code=$code AND status='ACTIVE'",
      { code: cfg.STORE_CODE },
    );
    found(store);
    req.store = store.id;
    res.ok = (data, meta = {}) =>
      res.json({ data, meta: { ...res.locals.meta, ...meta } });
    next();
  });
  guestAccess(r, cfg);
  guestOrders(r, cfg);
  publicForms(r, cfg);
  r.get("/categories", async (req, res) =>
    res.ok(
      await query(
        "SELECT id,name,slug FROM categories WHERE store_id=$store AND status='ACTIVE' AND deleted_at IS NULL ORDER BY sort_order,name",
        { store: req.store },
      ),
    ),
  );
  r.get("/menu", async (req, res) => {
    const filters = criteria.parse(req.query);
    const {
      data,
      meta: { total, page, limit },
    } = await read(req.store, "menu", filters, () =>
      searchProducts(req.store, filters),
    );
    res.ok(
      data.map(({ code, hasImage, ...row }) => ({
        ...row,
        slug: code.toLowerCase(),
        image: hasImage ? photo(code) : null,
      })),
      { total, page, limit },
    );
  });
  r.get("/products/:slug", async (req, res) => {
    const code = slug.parse(req.params.slug);
    res.ok(
      await read(req.store, "detail", code, () =>
        transaction((t) => detail(t, req.store, code)),
      ),
    );
  });
  r.get("/products/:slug/image", async (req, res) => {
    const row = await one(
      "SELECT p.image_key storage_key" +
        active +
        " AND EXISTS(SELECT 1 FROM files f WHERE f.storage_key=p.image_key AND f.store_id=$store AND f.purpose='MENU' AND f.status='ACTIVE')",
      { code: slug.parse(req.params.slug), store: req.store },
    );
    found(row);
    res.type("image/webp").sendFile(row.storage_key, {
      root: resolve(process.env.FILE_STORAGE_PATH || "./storage"),
      dotfiles: "deny",
    });
  });
  return r;
}
