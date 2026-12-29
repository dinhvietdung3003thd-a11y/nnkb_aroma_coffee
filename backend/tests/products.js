import { processExport } from "../src/modules/catalog/export.js";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { Router } from "express";
import { createApp } from "../src/app.js";
import { catalogRoutes } from "../src/modules/catalog/routes.js";
import { authRoutes } from "../src/modules/auth/routes.js";
import { db } from "../src/database/index.js";
import { query } from "../src/modules/auth/repository.js";
const cfg = {
  STORE_CODE: "AROMA",
  JWT_ACCESS_SECRET: randomUUID(),
  JWT_REFRESH_SECRET: randomUUID(),
  COOKIE_SECURE: "false",
};
const routes = Router().use("/auth", authRoutes(cfg)).use(catalogRoutes(cfg));
const server = createApp({ routes, log: () => {} }).listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
let token;
async function api(
  path,
  status = 200,
  data,
  method = data ? "POST" : "GET",
  headers = {},
) {
  const res = await fetch(
    "http://127.0.0.1:" + server.address().port + "/api/v1/" + path,
    {
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + token,
        ...headers,
      },
      method,
      body: JSON.stringify(data),
    },
  );
  if (res.status !== status)
    throw Error(
      path +
        " expected " +
        status +
        " got " +
        res.status +
        " " +
        (await res.text()),
    );
  if (status !== 204) return res.json();
}
const code = randomUUID().slice(0, 8);
try {
  await api("products", 401);
  token = (
    await api("auth/login", 200, {
      email: "owner@aroma.test",
      password: process.env.DEV_OWNER_PASSWORD,
    })
  ).data.accessToken;
  const category = (
    await api("categories", 201, { name: "QA " + code, slug: code, code })
  ).data;
  const upload = async (path, fields, buffer, expected = 200) => {
    const body = new FormData();
    for (const [key, value] of Object.entries(fields)) body.append(key, value);
    body.append("file", new Blob([buffer]), "upload");
    const r = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/v1/" + path,
      { method: "POST", body, headers: { authorization: "Bearer " + token } },
    );
    const result = await r.json();
    assert.equal(r.status, expected, JSON.stringify(result.error));
    return result.data;
  };
  await upload("files", { purpose: "MENU" }, "bad", 422);
  const image = await upload(
    "files",
    { purpose: "MENU" },
    await sharp({
      create: { width: 4, height: 4, channels: 3, background: "black" },
    })
      .png()
      .toBuffer(),
    201,
  );
  const item = {
    pathImage: image.storageKey,
    productName: "Cà phê sữa đá",
    unit: "ly",
    trackingMode: "STOCK",
    quantity: "20",
    productType: category.id,
    price: 35000,
    description: "Đậm đà",
  };
  let first;
  for (let i = 0; i < 26; i++) {
    const { data } = await api("products", 201, {
      ...item,
      code: code + "-" + i,
    });
    assert.equal(typeof data.productId, "string");
    assert.equal(data.price, 35000);
    first ??= data;
  }
  await api("products", 409, { ...item, code: code + "-0" });
  const list = "products?category=" + category.id;
  for (const [size, pages] of [
    [10, [10, 10, 6]],
    [15, [15, 11]],
  ]) {
    const ids = new Set();
    for (const [i, count] of pages.entries()) {
      const r = await api(list + "&page=" + (i + 1) + "&limit=" + size);
      assert.equal(r.meta.total, 26);
      assert.equal(r.data.length, count);
      r.data.forEach((x) => ids.add(x.productId));
    }
    assert.equal(ids.size, 26);
  }
  for (const q of ["ca phe sua da", "Cà phê", "dam da"])
    assert.equal(
      (
        await api(
          list + "&minPrice=30000&maxPrice=50000&q=" + encodeURIComponent(q),
        )
      ).meta.total,
      26,
    );
  await api(list + "&limit=20", 422);
  const exported = await api(
    "products/export?scope=filtered&format=json&category=" + category.id,
  );
  assert.equal(exported.length, 26);
  assert.equal(exported[0].Price, 35000);
  const selected = await api("products/export", 200, {
    scope: "selected",
    format: "json",
    ids: [first.productId],
  });
  assert.equal(selected.length, 1);
  assert.equal(selected[0].ProductID, first.productId);
  await api("products/export?format=json", 422);
  const path = "products/" + first.productId;
  await api(path, 200, { version: 1, price: 52000 }, "PATCH");
  await api(path, 409, { version: 1, price: 1 }, "PATCH");
  assert.equal((await api(path)).data.price, 52000);
  await api(path, 204, undefined, "DELETE", { "If-Match": "2" });
  await api(path, 404);
  await api(path + "/restore", 200, { version: 3 });
  await api("categories/" + category.id, 409, undefined, "DELETE", {
    "If-Match": "1",
  });
  const ids = (await api(list)).data.slice(0, 3).map((x) => x.productId);
  const copy = (key, items = ids, status = 200) =>
    api("products/bulk-duplicate", status, { ids: items }, "POST", {
      "Idempotency-Key": key,
    });
  const key = randomUUID();
  const [a, b, c] = await Promise.all([
    copy(key),
    copy(key),
    copy(randomUUID()),
  ]);
  assert.deepEqual(a.data, b.data);
  assert.equal(new Set([...a.data.ids, ...c.data.ids]).size, 6);
  await copy(key, ids.slice(0, 2), 409);
  const draft = (await api("products/" + a.data.ids[0])).data;
  assert.equal(draft.pathImage, image.storageKey);
  await api("files/" + image.id, 409, undefined, "DELETE");
  const preview = (data) =>
    upload("products/import/preview", { format: "json" }, JSON.stringify(data));
  const imported = {
    Code: code + "-new",
    ProductName: "Matcha",
    Price: 30000,
    ProductType: category.id,
    Unit: "ly",
    TrackingMode: "STOCK",
  };
  const bad = await preview([
    imported,
    { ...imported, Code: code + "-bad", Price: -5 },
  ]);
  assert(!bad.commitAllowed);
  await api("products/import/" + bad.jobId + "/commit", 409, {}, "POST", {
    "Idempotency-Key": randomUUID(),
  });
  const good = await preview([imported]);
  assert(good.commitAllowed);
  for (let i = 0; i < 2; i++)
    await api("products/import/" + good.jobId + "/commit", 200, {}, "POST", {
      "Idempotency-Key": randomUUID(),
    });
  assert.equal((await api(list + "&q=Matcha")).meta.total, 1);
  console.log(
    "Multipart image protection, import rollback and double commit passed",
  );
  assert.equal(draft.status, "DRAFT");
  assert.equal(Number(draft.quantity), 0);
  await api(
    "products/bulk-delete",
    404,
    { ids: [ids[0], "99999999999999"] },
    "POST",
    { "Idempotency-Key": randomUUID() },
  );
  await api("products/" + ids[0]);
  await api("products/bulk-delete", 200, { ids }, "POST", {
    "Idempotency-Key": randomUUID(),
  });
  await api("products/" + ids[0], 404);
  const optionsPath = path + "/variants";
  await api(optionsPath, 201, {
    sku: code + "-S",
    label: "S",
    isDefault: true,
    price: 33000,
    status: "ACTIVE",
  });
  const sizes = await api(optionsPath);
  assert.equal(sizes.data[0].label, "S");
  const tops = await api("toppings");
  const version = (await api(path)).data.version;
  await api(
    path + "/toppings",
    204,
    { version, items: [{ toppingId: tops.data[0].id, minQty: 0, maxQty: 2 }] },
    "PUT",
  );
  await api(
    path + "/options",
    204,
    {
      version: version + 1,
      items: [
        { name: "Sugar", minSelect: 0, maxSelect: 1, options: ["30%", "50%"] },
      ],
    },
    "PUT",
  );
  await api("preferences/product-columns", 200, ["price"], "PUT");
  assert.deepEqual((await api("preferences/product-columns")).data, ["price"]);
  await api(
    "preferences/product-columns",
    200,
    ["pathImage", "productType", "price", "quantity", "status"],
    "PUT",
  );
  if (process.env.LARGE_FIXTURE === "true") {
    await query(
      "INSERT INTO products(store_id,code,name,normalized_name,category_id,unit,price_vnd,tracking_mode) WITH RECURSIVE n AS (SELECT 1 i UNION ALL SELECT i+1 FROM n WHERE i<510) SELECT c.store_id,CONCAT($code,'B',i),'Test','test',c.id,'ly',25000,'STOCK' FROM n CROSS JOIN categories c WHERE c.id=$cat",
      { code, cat: category.id },
    );
    const job = await api(
      "products/export?scope=filtered&format=json&category=" + category.id,
      202,
    );
    await processExport();
    const result = await api("jobs/" + job.data.jobId + "/result");
    assert(result.length > 510);
    console.log("Async scoped export passed");
  }
  console.log("Concurrent copies, replay, mismatch, atomic deletion passed");
  console.log("T04–06 API, filters and Unicode search passed");
} finally {
  server.close();
  await query(
    "UPDATE products p JOIN categories c ON c.id=p.category_id SET p.deleted_at=UTC_TIMESTAMP() WHERE c.slug=$code AND c.name=$name",
    { code, name: "QA " + code },
  );
  await query(
    "UPDATE categories SET deleted_at=UTC_TIMESTAMP() WHERE slug=$code AND name=$name",
    { code, name: "QA " + code },
  );
  await db.close();
}
