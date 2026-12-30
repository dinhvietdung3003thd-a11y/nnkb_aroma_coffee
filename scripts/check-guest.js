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
const table = (await call("tables")).find((t) => t.status === "FREE");
assert(table);
const session = await call("tables/" + table.id + "/sessions", {});
const path = "table-sessions/" + session.id;
let closed = false;
try {
  const { pin } = await call(path + "/guest-code", {
    version: session.version,
  });
  const data = { table: table.qrPublicCode, pin };
  token = "";
  await call(
    "public/table-sessions/verify",
    { table: data.table },
    "POST",
    undefined,
    422,
  );
  await call(
    "public/table-sessions/verify",
    { ...data, pin: pin === "11111111" ? "22222222" : "11111111" },
    "POST",
    undefined,
    401,
  );
  const verified = await call("public/table-sessions/verify", data);
  assert.equal(verified.table, table.code);
  token = verified.token;
  const bearer = token;
  assert.equal((await call("public/table-sessions/current")).active, true);
  await call("orders", undefined, "GET", undefined, 401);
  token = owner;
  await call(path + "/close", { version: session.version });
  closed = true;
  token = bearer;
  await call("public/table-sessions/current", undefined, "GET", undefined, 401);
  token="";await call("public/table-sessions/verify", data, "POST", undefined, 401);
  console.log(
    "T31 static QR denied, verified session limited, closure revoked PIN and token",
  );
} finally {
  token = owner;
  if (!closed) await call(path + "/close", { version: session.version });
}
