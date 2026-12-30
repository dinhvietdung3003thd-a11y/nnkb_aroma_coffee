import { enrich, hybrid } from "../ai/vector.js";
import { query, transaction } from "../auth/repository.js";
export async function snapshots(store, ids, tx) {
  if (!ids.length) return [];
  if (!tx) return transaction((t) => snapshots(store, ids, t));
  const bind = { store };
  const keys = ids
    .map((id, i) => {
      bind["id" + i] = id;
      return "$id" + i;
    })
    .join(",");
  const products = await query(
    `SELECT p.*,c.name category_name, c.status category_status,c.deleted_at category_deleted,
COALESCE(s.source_version,1) source_version FROM products p JOIN categories c ON c.id=p.category_id
LEFT JOIN search_sync_state s ON s.store_id=p.store_id AND s.entity_type='product' AND s.entity_id=p.id
WHERE p.store_id=$store AND p.id IN (${keys})`,
    bind,
    tx,
  );
  const variants = await query(
    "SELECT * FROM product_variants WHERE store_id=$store AND product_id IN (" +
      keys +
      ") ORDER BY id",
    bind,
    tx,
  );
  const ingredients = await query(
    "SELECT v.product_id,v.id variant,i.id,i.name FROM product_variants v JOIN recipes r ON r.product_variant_id=v.id AND r.status='ACTIVE' JOIN recipe_lines l ON l.recipe_id=r.id JOIN stock_items si ON si.id=l.stock_item_id JOIN ingredients i ON i.id=si.ingredient_id WHERE v.store_id=$store AND v.status='ACTIVE' AND v.product_id IN (" +
      keys +
      ") ORDER BY i.id",
    bind,
    tx,
  );
  return products.map((p) => {
    const sizes = variants.filter((v) => v.product_id === p.id);
    const list = (
      sizes.length
        ? sizes.filter((v) => v.status === "ACTIVE")
        : [{ id: "base", label: p.unit, price_vnd: p.price_vnd }]
    ).map((v) => ({
      variant_id: v.id,
      label: v.label,
      price_vnd: Number(v.price_vnd),
      available: Number(v.available_qty ?? p.quantity) > 0,
    }));
    const parts = ingredients.filter((i) => i.product_id === p.id);
    const complete = list.every((v) =>
      parts.some((i) => i.variant === v.variant_id),
    );
    const prices = list.map((v) => v.price_vnd);
    const active = !!(
      list.length &&
      p.status === "ACTIVE" &&
      !p.deleted_at &&
      !p.category_deleted &&
      p.category_status === "ACTIVE"
    );
    const document = {
      product_id: p.id,
      store_id: store,
      source_version: Number(p.source_version),
      active,
      updated_at: p.updated_at,
    };
    if (active)
      Object.assign(document, {
        ingredient_ids: complete ? [...new Set(parts.map((i) => i.id))] : [],
        ingredient_names: [...new Set(parts.map((i) => i.name))],
        code: p.code,
        name: p.name,
        suggest: p.name,
        status: p.status,
        description: p.description,
        category_id: p.category_id,
        category_name: p.category_name,
        unit: p.unit,
        tags: p.tags,
        allergen_ids: p.allergen_json || [],
        variants: list,
        min_price: Math.min(...prices),
        max_price: Math.max(...prices),
      });
    return { document, image: p.image_key };
  });
}
export async function writeBatch(client, index, store, ids) {
  const rows = await snapshots(store, ids);
  if (!rows.length) return;
  if (hybrid) await enrich(rows);
  const operations = rows.flatMap(({ document: d }) => [
    {
      index: {
        _index: index,
        _id: store + ":" + d.product_id,
        version: d.source_version,
        version_type: "external_gte",
      },
    },
    d,
  ]);
  const result = await client.bulk({ operations }, { requestTimeout: 15000 });
  if (
    result.items.some(
      ({ index }) => index.status >= 300 && index.status !== 409,
    )
  )
    throw Error("Index operation failed");
  return rows;
}
