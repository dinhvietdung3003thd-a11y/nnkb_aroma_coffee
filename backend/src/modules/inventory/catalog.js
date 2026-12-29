import { query } from "../auth/repository.js";
import { requireValue as check } from "../auth/validator.js";
import { D, refresh } from "./recipe.js";
import { createStock, lockStock } from "./ledger.js";
import { receive } from "./stock.js";
import { lastId } from "../orders/events.js";
export async function guard(t, ctx, before, data) {
  if (ctx.catalogBootstrap) return;
  const { store } = ctx;
  if (before) {
    check(
      new D(data.quantity).eq(before.quantity),
      422,
      "DERIVED",
      "Điều chỉnh số lượng qua kho",
    );
    check(
      data.trackingMode === before.trackingMode,
      409,
      "MODE",
      "Không đổi cách quản lý khi sản phẩm đã tạo",
    );
  }
  if (data.trackingMode === "RECIPE") {
    check(
      before || new D(data.quantity).isZero(),
      422,
      "DERIVED",
      "Số phần được tính từ định lượng",
    );
    if (data.status === "ACTIVE") {
      const rows =
        before &&
        (await query(
          "SELECT v.id,r.id recipe FROM product_variants v LEFT JOIN recipes r ON r.product_variant_id=v.id AND r.status='ACTIVE' WHERE v.product_id=$id AND v.store_id=$store AND v.status='ACTIVE' FOR SHARE",
          { id: before.productId, store },
          t,
        ));
      check(
        rows?.length && rows.every((r) => r.recipe),
        422,
        "NO_RECIPE",
        "Tạo bản nháp và kích hoạt công thức cho từng size trước khi bán",
      );
    }
  }
}
export async function provision(
  t,
  ctx,
  p,
  opening = "0",
  createDefault = false,
) {
  const store = ctx.store;
  if (p.trackingMode !== "STOCK") return;
  let variants = await query(
    "SELECT v.id,s.id stock FROM product_variants v LEFT JOIN stock_items s ON s.product_variant_id=v.id WHERE v.product_id=$id ORDER BY v.is_default DESC,v.id",
    { id: p.productId },
    t,
  );
  if (!variants.length && (createDefault || new D(opening).gt(0))) {
    await query(
      "INSERT INTO product_variants(store_id,product_id,sku,label,price_vnd,is_default) VALUES($store,$productId,$sku,$unit,$price,1)",
      { ...p, store, sku: "BASE-" + p.productId },
      t,
    );
    variants = [{ id: await lastId(t) }];
  }
  for (const [index, v] of variants.entries()) {
    if (v.stock) continue;
    const stock = await createStock(t, store, "pcs", null, v.id);
    if (!index && new D(opening).gt(0)) {
      const balance = (await lockStock(t, store, [stock])).get(stock);
      await receive(
        t,
        ctx,
        balance,
        {
          qty: opening,
          lotCode: "OPENING",
          unitCost: 0,
          reason: "Khởi tạo sản phẩm",
        },
        { type: "OPENING", event: "OPEN:" + stock },
      );
    }
  }
  await refresh(t, store, p.productId);
}
