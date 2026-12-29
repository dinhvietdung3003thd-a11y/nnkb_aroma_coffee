import { z } from "zod";
import { id } from "../auth/validator.js";
export const fold = (s) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("đ", "d")
    .trim()
    .replace(/\s+/g, " ");
export const version = z.number().int().positive();
const money = z.number().int().safe().nonnegative();
const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{1,48}$/);
const image = z
  .string()
  .regex(/^[a-zA-Z0-9_.-]{1,180}$/)
  .nullable();
const name = z.string().trim().min(1).max(160);
export const product = z.strictObject({
  code,
  productName: name,
  productType: id,
  price: money,
  unit: z.string().trim().min(1).max(32),
  quantity: z
    .string()
    .regex(/^\d{1,12}(\.\d{1,6})?$/)
    .default("0"),
  description: z.string().trim().max(2000).default(""),
  trackingMode: z.enum(["STOCK", "RECIPE"]),
  pathImage: image.default(null),
  status: z.enum(["DRAFT", "ACTIVE", "INACTIVE"]).default("DRAFT"),
  tags: z.array(z.string().trim().min(1).max(64)).max(30).default([]),
  allergens: z
    .array(z.string().trim().min(1).max(64))
    .max(30)
    .nullable()
    .default(null),
});
export const category = z.strictObject({
  code,
  name,
  slug: z.string().regex(/^[a-z0-9-]{1,180}$/),
  sortOrder: z.number().int().default(0),
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
  pathImage: image.default(null),
});
export const filters = z
  .strictObject({
    q: z.string().trim().max(128).default(""),
    category: id.optional(),
    status: product.shape.status.unwrap().optional(),
    minPrice: z.coerce.number().pipe(money).optional(),
    maxPrice: z.coerce.number().pipe(money).optional(),
    from: z.iso.datetime().optional(),
    to: z.iso.datetime().optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce
      .number()
      .refine((n) => [10, 15].includes(n))
      .default(10),
    sort: z
      .enum([
        "createDate",
        "updateDate",
        "productName",
        "code",
        "price",
        "quantity",
      ])
      .default("createDate"),
    order: z.enum(["asc", "desc"]).default("desc"),
    trash: z.enum(["true", "false"]).default("false"),
  })
  .refine(
    (d) =>
      (d.minPrice ?? 0) <= (d.maxPrice ?? Number.MAX_SAFE_INTEGER) &&
      (!d.from || !d.to || Date.parse(d.from) < Date.parse(d.to)),
  );
