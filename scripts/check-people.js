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

const owner = token;
const data = {
  email: code + "@example.test",
  password: randomUUID() + "!aA9",
  displayName: code,
};
await call("auth/register", data);
token = (
  await call("auth/login", { email: data.email, password: data.password })
).accessToken;
const mine = await call("me/loyalty");
assert.equal(mine.name, code);
assert.equal(Number(mine.points), 0);
for (const path of [
  "customers",
  "customers/1",
  "customers/1/orders",
  "customers/1/loyalty",
  "employees",
  "shifts/history",
  "promotions",
])
  await call(path, undefined, "GET", undefined, 403);
await call(
  "customers/" + mine.id + "/loyalty-adjustments",
  { delta: 9, reason: code },
  "POST",
  undefined,
  403,
);
token = owner;
const member = await call("customers/" + mine.id);
await call(
  "customers/" + mine.id,
  { version: member.version, name: code, consent: true },
  "PATCH",
);
const key = randomUUID();
for (let n = 0; n < 2; n++)
  await call(
    "customers/" + mine.id + "/loyalty-adjustments",
    { delta: 9, reason: code },
    "POST",
    key,
  );
assert.equal(
  Number((await call("customers/" + mine.id + "/loyalty")).points),
  9,
);
console.log("P07 scope, staff consent and idempotent adjustment OK");
