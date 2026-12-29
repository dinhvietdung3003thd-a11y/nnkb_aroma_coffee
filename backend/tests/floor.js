import { db } from "../src/database/index.js";
import { query, one, transaction } from "../src/modules/auth/repository.js";
import { open, change } from "../src/modules/orders/floor.js";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
try {
  const ctx = {
    ...(await one(
      "SELECT id actor,store_id store FROM users WHERE email='owner@aroma.test' LIMIT 1",
    )),
    requestId: randomUUID(),
  };
  const area = (
    await one("SELECT id FROM areas WHERE store_id=$store LIMIT 1", ctx)
  ).id;
  const tables = [];
  for (let i = 0; i < 3; i++) {
    const qr = randomUUID();
    await query(
      "INSERT INTO tables(store_id,area_id,code,capacity,qr_public_code) VALUES($store,$area,$code,2,$qr)",
      { ...ctx, area, qr, code: "QA-" + qr.slice(0, 8) },
    );
    tables.push(
      (await one("SELECT id FROM tables WHERE qr_public_code=$qr", { qr })).id,
    );
  }
  const results = await Promise.allSettled(
    [1, 2].map(() => transaction((t) => open(t, ctx, tables[0]))),
  );
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(results.find((r) => r.status === "rejected").reason.status, 409);
  const first = results.find((r) => r.value).value;
  await transaction((t) =>
    change(t, ctx, first.id, "move", { targetTableId: tables[1], version: 1 }),
  );
  const other = await transaction((t) => open(t, ctx, tables[2]));
  await transaction((t) =>
    change(t, ctx, first.id, "merge", {
      targetTableId: tables[2],
      version: 2,
      targetVersion: 1,
    }),
  );
  await transaction((t) => change(t, ctx, other.id, "close", { version: 2 }));
  for (const id of tables)
    await query("UPDATE tables SET status='MAINTENANCE' WHERE id=$id", { id });
  console.log("T14 single active session, move, merge and close passed");
} finally {
  await db.close();
}
