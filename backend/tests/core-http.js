import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { Router } from "express";
import { routes } from "../src/routes.js";
import { createApp } from "../src/app.js";
import { db } from "../src/database/index.js";
assert.equal(process.env.NODE_ENV, "development");
const cfg = {
  STORE_CODE: "AROMA",
  APP_BASE_URL: "http://localhost",
  COOKIE_SECURE: "false",
  JWT_ACCESS_SECRET: randomUUID(),
  JWT_REFRESH_SECRET: randomUUID(),
};
const router = routes(cfg).reduce(
  (r, [path, handler]) => r.use(path, handler),
  Router(),
);
const server = createApp({ routes: router, log: () => {} }).listen(
  0,
  "127.0.0.1",
);
await once(server, "listening");
const api = "http://127.0.0.1:" + server.address().port + "/api/v1/";
try {
  const paths = [
    "tables",
    "areas",
    "orders",
    "kitchen/tickets",
    "invoices",
    "shifts",
    "payments",
    "refunds",
    "reconciliation-cases",
    "suppliers",
    "ingredients",
    "inventory/balances",
    "inventory/alerts",
    "inventory/lots",
    "inventory/reconcile",
    "inventory/transactions",
    "stocktakes",
    "inventory/targets",
    "purchase-orders",
  ];
  const response = await fetch(api + "auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: "owner@aroma.test",
      password: process.env.DEV_OWNER_PASSWORD,
    }),
  });
  assert.equal(response.status, 200);
  const token = (await response.json()).data.accessToken;
  for (const path of paths) {
    const denied = await fetch(api + path);
    assert.equal(denied.status, 401, path);
    const result = await fetch(api + path, {
      headers: { Authorization: "Bearer " + token },
    });
    assert.equal(result.status, 200, path);
    assert.ok((await result.json()).data, path);
  }
  console.log("Core read access", paths.length);
  const headers = {
    Authorization: "Bearer " + token,
    "Content-Type": "application/json",
  };
  async function call(
    path,
    method = "GET",
    data,
    expected = 200,
    key = randomUUID(),
  ) {
    const r = await fetch(api + path, {
      method,
      headers: { ...headers, "Idempotency-Key": key },
      body: JSON.stringify(data),
    });
    assert.equal(r.status, expected, path);
    return (await r.json()).data;
  }
  const code = "QA-" + randomUUID().slice(0, 10);
  const ing = { code, name: "Đường thử " + code, baseUnit: "g" };
  const key = randomUUID();
  const created = await call("ingredients", "POST", ing, 200, key);
  assert.deepEqual(await call("ingredients", "POST", ing, 200, key), created);
  const item = "ingredients/" + created.id;
  await call(item, "PATCH", { ...ing, version: 1, minStock: "120" });
  await call(item, "PATCH", { ...ing, version: 1 }, 409);
  await call(item + "/conversions", "PUT", {
    version: 2,
    items: [{ fromUnit: "bag", dimension: "MASS", factor: "250" }],
  });
  const detail = await call(item);
  assert.equal(detail.items[0].fromUnit, "bag");
  const vendor = { code, name: "Đối tác " + code };
  const supplier = "suppliers/" + (await call("suppliers", "POST", vendor)).id;
  await call(supplier, "PATCH", { ...vendor, version: 1, address: "A" });
  await call(supplier + "/ingredients", "PUT", {
    version: 2,
    items: [{ ingredientId: created.id, sku: code }],
  });
  assert.equal((await call(supplier)).items[0].sku, code);
  for (const path of [supplier, item]) {
    await call(path, "DELETE", { version: 3 });
    assert.equal((await call(path)).status, "INACTIVE");
  }
  const [invoice] = await call("invoices");
  if (invoice) {
    const path = "invoices/" + invoice.id;
    assert.equal((await call(path)).code, invoice.code);
    for (const width of [58, 80]) {
      const file = await fetch(api + path + "/pdf?width=" + width, { headers });
      assert.equal(file.status, 200);
      assert.equal(
        Buffer.from(await file.arrayBuffer())
          .subarray(0, 4)
          .toString(),
        "%PDF",
      );
    }
  }
  console.log(
    "Replay, stale updates, conversion, supplier links and deactivation passed",
    invoice ? "PDF 58/80 OK" : "No invoices",
  );
} finally {
  server.close();
  await db.close();
}
