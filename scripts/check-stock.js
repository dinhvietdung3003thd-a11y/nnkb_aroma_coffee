import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
const url = "http://localhost:8080/api/v1/";
let token;
async function call(
  path,
  data,
  method = data ? "POST" : "GET",
  retry = randomUUID(),
  expected,
) {
  const res = await fetch(url + path, {
    method,
    headers: {
      Origin: "http://localhost:8080",
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
      "Idempotency-Key": retry,
    },
    body: JSON.stringify(data),
  });
  assert(expected ? res.status === expected : res.ok, path + " " + res.status);
  if (!expected) return (await res.json()).data;
}
token = (
  await call("auth/login", {
    email: "owner@aroma.test",
    password: process.env.DEV_OWNER_PASSWORD,
  })
).accessToken;
const code = "QA" + randomUUID().slice(0, 8);
const ing = await call("ingredients", { name: code, code, baseUnit: "g" });
const { stockItemId } = await call("ingredients/" + ing.id);
await call(
  "ingredients/" + ing.id + "/conversions",
  {
    version: 1,
    items: [{ fromUnit: "pack", factor: "100", dimension: "MASS" }],
  },
  "PUT",
);
const supplier = await call("suppliers", { name: code, code });
await call(
  "suppliers/" + supplier.id + "/ingredients",
  { version: 1, items: [{ ingredientId: ing.id, sku: code }] },
  "PUT",
);
const po = await call("purchase-orders", {
  supplierId: supplier.id,
  lines: [{ stockItemId, qty: "20", unitPrice: "100" }],
});
const path = "purchase-orders/" + po.id;
await call(path + "/order", { version: 1 });
for (const [i, qty] of ["8", "12"].entries()) {
  const doc = await call(path);
  const receipt = await call(path + "/receipts", {
    version: doc.version,
    lines: [
      { itemId: doc.lines[0].id, qty, unitPrice: "100", lotCode: code + i },
    ],
  });
  const key = randomUUID(),
    route = "purchase-receipts/" + receipt.id + "/confirm";
  const a = await call(route, { version: 1 }, "POST", key);
  assert.deepEqual(await call(route, { version: 1 }, "POST", key), a);
  assert.equal(a.status, i ? "RECEIVED" : "PARTIAL");
}
await call("inventory/receipts", {
  stockItemId,
  qty: "2",
  unit: "pack",
  unitCost: "10000",
  lotCode: code,
  reason: "QA pack",
});
const read = async () =>
  (await call("inventory/balances")).find((b) => b.id === stockItemId);
assert.equal(Number((await read()).available), 220);
const lot = (await call("inventory/lots")).find((l) => l.lotCode === code);
await call("inventory/issues", {
  stockItemId,
  qty: "30",
  lotId: lot.id,
  version: lot.version,
  reason: "QA issue",
});
assert.equal(Number((await read()).available), 190);
const topping = await call("toppings", {
  code,
  name: code,
  price: 1000,
  status: "ACTIVE",
});
const draft = await call("toppings/" + topping.id + "/recipes", {
  lines: [{ stockItemId, amount: "10" }],
});
await call("recipes/" + draft.id + "/activate", { version: 1 });
await call(
  "ingredients/" + ing.id,
  { version: 2 },
  "DELETE",
  randomUUID(),
  409,
);
assert.deepEqual(await call("inventory/reconcile"), []);
console.log(
  "API master data, conversion, PO partial receipt replay, issue, active recipe deletion guard passed",
);
