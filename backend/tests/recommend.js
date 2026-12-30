import assert from "node:assert/strict";
import { amount, recommendations } from "../src/modules/forecast/recommend.js";
import { one } from "../src/modules/auth/repository.js";
import { db } from "../src/database/index.js";
try {
  const row = { demand: "1100.50", available: "250", inbound: "90" };
  assert.equal(amount(row, 10, 100).suggested, "900");
  assert.equal(amount({ ...row, inbound: "4000" }, 10, 100).suggested, "0");
  const r = await one(
    "SELECT f.id runId, f.store_id store FROM forecast_runs f JOIN ai_jobs j ON j.id=f.job_id WHERE j.status='SUCCEEDED' ORDER BY f.id DESC LIMIT 1",
  );
  if (r) {
    const report = await recommendations(r.store, { runId: r.runId });
    assert(report.rows.every((x) => Number(x.suggested) >= 0));
    console.log("Ingredients", report.rows.length);
  }
  console.log("Stock, inbound, safety, pack and clamp OK");
} finally {
  await db.close();
}
