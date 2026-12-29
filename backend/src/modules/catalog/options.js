import { provision } from "../inventory/catalog.js";
import { refresh } from "../inventory/recipe.js";
import { z } from "zod";
import { query, one, transaction } from "../auth/repository.js";
import { id } from "../auth/validator.js";
import { version, product } from "./validator.js";
import { found, detail, conflict, record } from "./service.js";
const name = z.string().trim().min(1).max(100);
const status = z.enum(["ACTIVE", "INACTIVE"]);
const price = product.shape.price;
const variant = z.strictObject({
  sku: product.shape.code,
  label: name,
  price,
  isDefault: z.boolean(),
  status,
});
const topping = z.strictObject({
  name,
  code: product.shape.code,
  price,
  status,
});
export function installOptions(router, access) {
  const can = access("variant.manage");
  const read = access("product.read");
  router.get("/products/:id/variants", read, async (req, res) => {
    const p = id.parse(req.params.id);
    await detail(req.ctx.store, p);
    const bind = { store: req.ctx.store, p };
    const rows = await query(
      "SELECT id,sku,label,available_qty available,price_vnd price,is_default isDefault,status,version FROM product_variants WHERE store_id=$store AND product_id=$p ORDER BY is_default DESC,id",
      bind,
    );
    res.ok(
      rows.map((r) => ({
        ...r,
        price: Number(r.price),
        isDefault: !!r.isDefault,
      })),
      200,
      {
        toppings: await query(
          "SELECT topping_id toppingId,min_qty minQty,max_qty maxQty FROM product_toppings WHERE product_id=$p",
          bind,
        ),
        options: await query(
          "SELECT name,min_select minSelect,max_select maxSelect,options_json options FROM product_option_groups WHERE product_id=$p",
          bind,
        ),
      },
    );
  });
  router.get("/toppings", read, async (req, res) => {
    const rows = await query(
      "SELECT id,code,name,price_vnd price,status,version FROM toppings WHERE store_id=$store ORDER BY name,id",
      { store: req.ctx.store },
    );
    res.ok(rows.map((r) => ({ ...r, price: Number(r.price) })));
  });
  for (const isVariant of [true, false]) {
    const table = isVariant ? "product_variants" : "toppings";
    const schema = isVariant ? variant : topping;
    for (const method of isVariant
      ? ["post", "patch", "delete"]
      : ["post", "patch"]) {
      const create = method === "post";
      router[method](
        create
          ? isVariant
            ? "/products/:id/variants"
            : "/toppings"
          : isVariant
            ? "/variants/:id"
            : "/toppings/:id",
        can,
        async (req, res) => {
          const { store } = req.ctx;
          const key = req.params.id && id.parse(req.params.id);
          const input =
            method === "delete"
              ? {
                  version: version.parse(Number(req.get("If-Match"))),
                  status: "INACTIVE",
                }
              : (create ? schema : schema.partial().extend({ version })).parse(
                  req.body,
                );
          const objectId = await transaction(async (t) => {
            const old = create
              ? null
              : await one(
                  "SELECT * FROM " +
                    table +
                    " WHERE store_id=$store AND id=$key FOR UPDATE",
                  { store, key },
                  t,
                );
            if (!create) {
              found(old);
              conflict(old.version === input.version);
            }
            const data = schema.parse({
              ...(old && {
                status: old.status,
                price: Number(old.price_vnd),
                ...(isVariant
                  ? {
                      sku: old.sku,
                      label: old.label,
                      isDefault: !!old.is_default,
                    }
                  : { code: old.code, name: old.name }),
              }),
              ...Object.fromEntries(
                Object.entries(input).filter(([k]) => k !== "version"),
              ),
            });
            const p = isVariant ? (old?.product_id ?? key) : null;
            if (isVariant) {
              await detail(store, p, t);
              conflict(!data.isDefault || data.status === "ACTIVE");
              if (data.isDefault)
                await query(
                  "UPDATE product_variants SET is_default=0,version=version+1 WHERE product_id=$p AND is_default=1 AND id<>$except",
                  { p, except: old?.id ?? "0" },
                  t,
                );
              else
                conflict(
                  !old?.is_default &&
                    !!(await one(
                      "SELECT id FROM product_variants WHERE product_id=$p AND is_default=1",
                      { p },
                      t,
                    )),
                );
            }
            const set =
              (isVariant
                ? "product_id=$p,sku=$sku,label=$label,is_default=$isDefault"
                : "code=$code,name=$name") + ",price_vnd=$price,status=$status";
            await query(
              create
                ? "INSERT INTO " + table + " SET store_id=$store," + set
                : "UPDATE " +
                    table +
                    " SET " +
                    set +
                    ",version=version+1 WHERE store_id=$store AND id=$key",
              { ...data, p, key: key ?? null, store },
              t,
            );
            const result = create
              ? (await one("SELECT CAST(LAST_INSERT_ID() AS CHAR) id", {}, t))
                  .id
              : key;
            if (isVariant) {
              const row = await detail(store, p, t);
              if (row.trackingMode === "STOCK")
                await provision(t, req.ctx, row);
              else {
                if (data.status === "ACTIVE" && row.status === "ACTIVE")
                  conflict(
                    await one(
                      "SELECT id FROM recipes WHERE product_variant_id=$result AND status='ACTIVE'",
                      { result },
                      t,
                    ),
                  );
                await refresh(t, store, p);
              }
            }
            await record(req.ctx, t, table, result, method, old, data);
            return result;
          });
          if (method === "delete") return res.status(204).end();
          res.ok({ id: objectId }, create ? 201 : 200);
        },
      );
    }
  }
  const bounds = z.number().int().min(0).max(100);
  for (const type of ["toppings", "options"]) {
    const links = type === "toppings";
    const row = links
      ? z
          .strictObject({ toppingId: id, minQty: bounds, maxQty: bounds })
          .refine((r) => r.minQty <= r.maxQty && r.maxQty > 0)
      : z
          .strictObject({
            name,
            minSelect: bounds,
            maxSelect: bounds,
            options: z.array(name).min(1).max(50),
          })
          .refine(
            (r) =>
              r.minSelect <= r.maxSelect &&
              r.maxSelect <= r.options.length &&
              r.maxSelect > 0,
          );
    router.put("/products/:id/" + type, can, async (req, res) => {
      const p = id.parse(req.params.id);
      const { store } = req.ctx;
      const data = z
        .strictObject({ version, items: z.array(row).max(50) })
        .parse(req.body);
      await transaction(async (t) => {
        const item = await detail(store, p, t);
        conflict(item.version === data.version);
        await query(
          "DELETE FROM " +
            (links ? "product_toppings" : "product_option_groups") +
            " WHERE product_id=$p",
          { p },
          t,
        );
        for (const r of data.items) {
          if (links) {
            found(
              await one(
                "SELECT id FROM toppings WHERE id=$toppingId AND store_id=$store AND status='ACTIVE'",
                { ...r, store },
                t,
              ),
            );
            await query(
              "INSERT INTO product_toppings(store_id,product_id,topping_id,min_qty,max_qty) VALUES($store,$p,$toppingId,$minQty,$maxQty)",
              { store, p, ...r },
              t,
            );
          } else
            await query(
              "INSERT INTO product_option_groups(store_id,product_id,name,required,min_select,max_select,options_json) VALUES($store,$p,$name,$required,$minSelect,$maxSelect,$options)",
              {
                store,
                p,
                ...r,
                required: r.minSelect > 0,
                options: JSON.stringify(r.options),
              },
              t,
            );
        }
        await query(
          "UPDATE products SET version=version+1 WHERE id=$p",
          { p },
          t,
        );
        await record(req.ctx, t, "product", p, type, null, data);
      });
      res.status(204).end();
    });
  }
}
