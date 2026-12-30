import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
const origin = "http://localhost:8080";
let token;
async function call(path, body, key = randomUUID()) {
  const r = await fetch(origin + "/api/v1/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      "Idempotency-Key": key,
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify(body),
  });
  assert(r.ok, path + " " + r.status);
  return (await r.json()).data;
}
token = (
  await call("auth/login", {
    email: "owner@aroma.test",
    password: process.env.DEV_OWNER_PASSWORD,
  })
).accessToken;
const path = "ai/forecast/runs",
  key = randomUUID();
const { id } = await call(path, { horizon: 7 }, key);
assert.equal((await call(path, { horizon: 7 }, key)).id, id);
let run;
for (let i = 0; i < 50; i++) {
  run = await call(path + "/" + id);
  if (["SUCCEEDED", "FAILED"].includes(run.status)) break;
  await sleep(1000);
}
assert.equal(run.status, "SUCCEEDED", run.errorCode);
assert(run.series.length > 0);
for (const item of run.series) {
  const summary = run.metrics[item.variantId];
  assert.equal(item.predicted.length, summary.observations === 0 ? 0 : 7);
  assert(item.actual.every((a) => a.date <= run.asOf));
  assert(item.predicted.every((v) => Number(v.qty) >= 0 && v.date > run.asOf));
}
console.log(id, run.status, run.series.length, run.warnings);
