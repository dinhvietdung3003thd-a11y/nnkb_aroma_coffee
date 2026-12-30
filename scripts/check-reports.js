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

const day = (n) =>
  new Date(Date.now() + 25200000 + n * 86400000).toISOString().slice(0, 10);
const filters = { from: day(-7), to: day(1) },
  q = "?" + new URLSearchParams(filters);
assert(
  (await call("search/global?q=loi%20nhuan")).some(
    (r) => r.type === "report" && r.id === "profit",
  ),
);
const summary = await call("dashboard" + q);
const rows = await call("reports/revenue" + q);
assert.equal(
  Number(summary.summary.net),
  rows.reduce((n, r) => n + Number(r.net), 0),
);
const expense = await call("expenses", {
  amount: 1000,
  category: "QA",
  note: "QA check",
  occurredAt: new Date().toISOString(),
});
const prior = (await call("reports/profit" + q))[0];
await call("expenses/" + expense.id + "/approve", { version: 1 });
const next = (await call("reports/profit" + q))[0];
assert.equal(
  Number(prior.operatingProfit) - Number(next.operatingProfit),
  1000,
);
await call(
  "expenses/" + expense.id + "/approve",
  { version: 2 },
  "POST",
  undefined,
  409,
);
for (const kind of [
  "inventory",
  "products",
  "orders",
  "suppliers",
  "promotions",
  "refunds",
  "employees",
  "payments",
  "customers",
  "hourly",
  "shifts",
  "methods",
])
  await call("reports/" + kind + q);
for (const format of ["xlsx", "csv"]) {
  const { jobId } = await call("reports/export", {
    kind: "revenue",
    format,
    filters,
  });
  await call("jobs/" + jobId + "/result", undefined, "GET", undefined, 404);
  let buf;
  for (let i = 0; i < 40; i++) {
    const r = await fetch(url + "reports/export/" + jobId, {
      headers: { Authorization: "Bearer " + token },
    });
    if (r.status === 200) {
      buf = Buffer.from(await r.arrayBuffer());
      break;
    }
    assert.equal(r.status, 202);
    await new Promise((done) => setTimeout(done, 500));
  }
  assert(buf);
  if (format === "csv") assert(buf.toString().includes("cash-v1"));
  else assert.equal(buf.subarray(0, 2).toString(), "PK");
}
console.log(
  "Dashboard and totals, locked expense, 13 reports, export scope and files passed",
);
