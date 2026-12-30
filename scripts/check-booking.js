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
      ...(token ? {Authorization:"Bearer "+token}:{}),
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

const owner = token;
const table = (await call("tables")).find((x) => x.status === "FREE");
const time = Date.now() + 86400000 + Math.floor(Math.random() * 86400000);
const data = {
  tableId: table.id,
  guestName: "QA booking",
  phone: "0900123456",
  partySize: 1,
  startAt: new Date(time).toISOString(),
  endAt: new Date(time + 3600000).toISOString(),
};
token = "";
const request = () =>
  fetch(url + "public/reservations", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
const results = await Promise.all([request(), request()]);
assert.deepEqual(results.map((x) => x.status).sort(), [200, 409]);
const { id } = (await results.find((r) => r.ok).json()).data;
const name = "QA-" + randomUUID();
await call("public/contact", {
  name,
  emailOrPhone: "guest@example.test",
  body: "QA booking follow up",
});
await call("contacts", undefined, "GET", undefined, 401);
token = owner;
const contact = (await call("contacts")).find((r) => r.name === name);
await call(
  "contacts/" + contact.id,
  { version: 1, status: "RESOLVED" },
  "PATCH",
);
const row = await call("reservations/" + id);
assert.equal(row.phone, "+84900123456");
await call("reservations/" + id, { version: 1, status: "CONFIRMED" }, "PATCH");
await call("reservations/" + id + "/cancel", {
  version: 2,
  reason: "QA completed",
});
console.log(
  "P08 concurrent overlap denied, authorized decision, cancellation and contact passed",
);
