import assert from "node:assert/strict";
const routes = [
  "public/categories",
  "public/menu?q=SP001",
  "public/products/sp001",
];
const url = "http://localhost:8080";
const api = url + "/api/v1/";
const login = await fetch(api + "auth/login", {
  method: "POST",
  headers: { Origin: url, "Content-Type": "application/json" },
  body: JSON.stringify({
    email: "owner@aroma.test",
    password: process.env.DEV_OWNER_PASSWORD,
  }),
});
assert.equal(login.status, 200);
const token = (await login.json()).data.accessToken;
const product = (await (await fetch(api + "public/products/sp001")).json())
  .data;
const body = JSON.stringify({
  items: [
    { productId: product.productId, variantId: product.variants[0].id, qty: 1 },
  ],
});
const internal = ["tables", "kitchen/tickets", "orders/quote"];
const times = [];
await Promise.all(
  Array.from({ length: 50 }, async (_, i) => {
    for (let k = 0; k < 3; k++) {
      const staff = i % 2 === 1;
      const path = (staff ? internal : routes)[(i + k) % routes.length];
      const start = performance.now();
      const r = await fetch(api + path, {
        headers: staff
          ? {
              Origin: url,
              Authorization: "Bearer " + token,
              "Content-Type": "application/json",
            }
          : {},
        ...(path === "orders/quote" ? { method: "POST", body } : {}),
        signal: AbortSignal.timeout(10000),
      });
      assert.equal(r.status, 200, path);
      const { data } = await r.json();
      if (staff) assert.ok(data);
      else assert.ok(Array.isArray(data) ? data.length : data.slug === "sp001");
      times.push(performance.now() - start);
    }
  }),
);
console.log({
  n: times.length,
  p95: Math.ceil(times.sort((a, b) => a - b)[142]),
});
