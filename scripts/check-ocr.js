import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
const url = "http://localhost:8080/api/v1/";
const login = await fetch(url + "auth/login", {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Origin: "http://localhost:8080",
  },
  body: JSON.stringify({
    email: "owner@aroma.test",
    password: process.env.DEV_OWNER_PASSWORD,
  }),
});
assert(login.ok);
const headers = {
  Authorization: "Bearer " + (await login.json()).data.accessToken,
  Origin: "http://localhost:8080",
};
const jobs = url + "ai/ocr/jobs";
assert.equal((await fetch(jobs)).status, 401);
async function submit(file, key, status) {
  const form = new FormData();
  form.set("file", new Blob([file], { type: "image/png" }), "invoice.png");
  const res = await fetch(jobs, {
    method: "POST",
    headers: { ...headers, "Idempotency-Key": key },
    body: form,
  });
  assert.equal(res.status, status);
  return (await res.json()).data;
}
const file = readFileSync(process.argv[2] || ".local/ocr.png"),
  key = randomUUID();
await submit("invalid", randomUUID(), 422);
const initial = await submit(file, key, 202);
assert.deepEqual(await submit(file, key, 202), initial);
assert.equal((await submit(file, randomUUID(), 202)).duplicate, true);
const path = jobs + "/" + initial.jobId;
let job;
for (let n = 0; n < 40; n++) {
  job = (await (await fetch(path, { headers })).json()).data;
  if (["SUCCEEDED", "FAILED"].includes(job.status)) break;
  await sleep(1000);
}
assert.equal(job.status, "SUCCEEDED", job.errorCode ?? job.status);
assert.equal(job.extraction.candidates.total, 113000);
assert.equal(job.reviewStatus, "REVIEW");
assert.equal(job.purchaseOrderId, null);
const img = await fetch(path + "/pages/1", { headers });
assert.equal(img.headers.get("content-type"), "image/png");
assert.equal(
  Buffer.from(await img.arrayBuffer())
    .subarray(1, 4)
    .toString(),
  "PNG",
);
console.log("OCR job, duplicate, idempotency, draft, preview OK", job.id);
