import { guard, provision } from "../inventory/catalog.js";
import { publish } from "../search/events.js";
import { query, one, transaction } from "../auth/repository.js";
import { requireValue as check } from "../auth/validator.js";
import { fold, product, category } from "./validator.js";
export const found = (v) =>
  check(v, 404, "NOT_FOUND", "Không tìm thấy dữ liệu");
export const conflict = (v) =>
  check(v, 409, "CONFLICT", "Dữ liệu đã thay đổi hoặc đang được sử dụng");
export const productFields =
  "id productId,code,name productName,category_id productType,image_key pathImage,unit,price_vnd price,quantity,tracking_mode trackingMode,description,status,version,tags,allergen_json allergens,created_at createDate,updated_at updateDate,deleted_at deletedAt";
export const categoryFields =
  "id,code,name,slug,image_key pathImage,sort_order sortOrder,status,version";
const columns = {
  productName: "name",
  productType: "category_id",
  price: "price_vnd",
  pathImage: "image_key",
  trackingMode: "tracking_mode",
  sortOrder: "sort_order",
  allergens: "allergen_json",
};
export const dto = (row) => ({ ...row, price: Number(row.price) });
export async function detail(store, id, t, archived = false) {
  const row = await one(
    "SELECT " +
      productFields +
      " FROM products WHERE store_id=$store AND id=$id" +
      (archived ? "" : " AND deleted_at IS NULL") +
      (t ? " FOR UPDATE" : ""),
    { store, id },
    t,
  );
  found(row);
  return dto(row);
}
export async function search(store, f) {
  const conditions = [
    "store_id=$store",
    f.trash === "true" ? "deleted_at IS NOT NULL" : "deleted_at IS NULL",
  ];
  const bind = { store, limit: f.limit, offset: (f.page - 1) * f.limit };
  for (const [key, expression] of Object.entries({
    category: "category_id=",
    status: "status=",
    minPrice: "price_vnd>=",
    maxPrice: "price_vnd<=",
    from: "created_at>=",
    to: "created_at<",
  })) {
    if (f[key] !== undefined) {
      conditions.push(expression + "$" + key);
      bind[key] = ["from", "to"].includes(key) ? new Date(f[key]) : f[key];
    }
  }
  if (f.q) {
    bind.q = "%" + fold(f.q).replace(/[!%_]/g, "!$&") + "%";
    bind.exact = f.q;
    bind.folded = fold(f.q);
    conditions.push(
      "(normalized_name LIKE $q ESCAPE '!' OR code LIKE $q ESCAPE '!' OR description LIKE $q ESCAPE '!')",
    );
  }
  const where = " FROM products WHERE " + conditions.join(" AND ");
  const order =
    (f.q ? "(code=$exact) DESC,(normalized_name=$folded) DESC," : "") +
    {
      productName: "name",
      createDate: "created_at",
      updateDate: "updated_at",
      price: "price_vnd",
      quantity: "quantity",
      code: "code",
    }[f.sort] +
    " " +
    f.order +
    ",id " +
    f.order;
  return transaction(async (t) => {
    const total = Number((await one("SELECT COUNT(*) n" + where, bind, t)).n);
    const rows = await query(
      "SELECT " +
        productFields +
        ",EXISTS(SELECT 1 FROM product_variants pv WHERE pv.product_id=products.id AND pv.status='ACTIVE' AND pv.available_qty>0) sellable" +
        where +
        " ORDER BY " +
        order +
        " LIMIT $limit OFFSET $offset",
      bind,
      t,
    );
    return {
      data: rows.map(dto),
      meta: {
        total,
        page: f.page,
        limit: f.limit,
        totalPages: Math.ceil(total / f.limit),
      },
    };
  });
}
export async function record(ctx, t, type, id, action, before, after) {
  await publish(t, ctx.store, type, id);
  await query(
    "INSERT INTO audit_logs(store_id,actor_id,request_id,action,entity_type,entity_id,before_json,after_json) VALUES($store,$actor,$requestId,$action,$type,$id,$before,$after)",
    {
      store: ctx.store,
      actor: ctx.actor,
      requestId: ctx.requestId,
      type,
      id,
      action: type + "." + action,
      before: before ? JSON.stringify(before) : null,
      after: after ? JSON.stringify(after) : null,
    },
    t,
  );
}
export async function save(ctx, t, type, id, patch) {
  const isProduct = type === "product";
  const schema = isProduct ? product : category;
  const table = isProduct ? "products" : "categories";
  const fields = isProduct ? productFields : categoryFields;
  const { store } = ctx;
  const read = () =>
    one(
      "SELECT " +
        fields +
        " FROM " +
        table +
        " WHERE store_id=$store AND id=$id AND deleted_at IS NULL FOR UPDATE",
      { store, id },
      t,
    );
  const before = id ? await read() : null;
  if (id) {
    found(before);
    conflict(before.version === patch.version);
  }
  const input = Object.fromEntries(
    Object.keys(schema.shape).map((k) => [
      k,
      Object.hasOwn(patch, k) ? patch[k] : before?.[k],
    ]),
  );
  if (isProduct && typeof input.price === "string")
    input.price = Number(input.price);
  const data = schema.parse(input);
  if (isProduct) await guard(t, ctx, before, data);
  if (data.pathImage)
    found(
      await one(
        "SELECT id FROM files WHERE store_id=$store AND storage_key=$key AND purpose='MENU' AND status='ACTIVE' FOR SHARE",
        { store, key: data.pathImage },
        t,
      ),
    );
  if (isProduct) {
    const cat = await one(
      "SELECT status FROM categories WHERE store_id=$store AND id=$category AND deleted_at IS NULL FOR SHARE",
      { store, category: data.productType },
      t,
    );
    found(cat);
    conflict(cat.status === "ACTIVE" || data.status !== "ACTIVE");
  } else if (id && data.status === "INACTIVE") {
    conflict(
      !(await one(
        "SELECT id FROM products WHERE category_id=$id AND status='ACTIVE' AND deleted_at IS NULL LIMIT 1",
        { id },
        t,
      )),
    );
  }
  const values = Object.fromEntries(
    Object.entries(data).map(([k, v]) => [
      columns[k] ?? k,
      Array.isArray(v) ? JSON.stringify(v) : v,
    ]),
  );
  if (isProduct) values.normalized_name = fold(data.productName);
  const assignments = Object.keys(values)
    .map((k) => k + "=$" + k)
    .join(",");
  if (id)
    await query(
      "UPDATE " +
        table +
        " SET " +
        assignments +
        ",version=version+1 WHERE store_id=$store AND id=$id",
      { ...values, store, id },
      t,
    );
  else {
    await query(
      "INSERT INTO " + table + " SET store_id=$store," + assignments,
      { ...values, store },
      t,
    );
    id = (await one("SELECT CAST(LAST_INSERT_ID() AS CHAR) id", {}, t)).id;
  }
  if (
    isProduct &&
    !ctx.catalogBootstrap &&
    (!before || (data.status === "ACTIVE" && before.status !== "ACTIVE"))
  )
    await provision(
      t,
      ctx,
      { ...data, productId: id },
      before ? "0" : data.quantity,
      data.status === "ACTIVE",
    );
  const after = await read();
  await record(ctx, t, type, id, before ? "update" : "create", before, after);
  return isProduct ? dto(after) : after;
}
