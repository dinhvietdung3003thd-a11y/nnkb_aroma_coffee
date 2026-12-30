import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { Router } from "express";
import { createApp } from "../src/app.js";
import { db } from "../src/database/index.js";
import { one, query } from "../src/modules/auth/repository.js";
import { expireBookings, publicForms } from "../src/modules/public/booking.js";
if (process.env.NODE_ENV !== "development") throw Error("Development only");
let server;
try {
  const { store, id } = await one(
    "SELECT store_id store,id FROM tables WHERE status='FREE' LIMIT 1",
  );
  const name = "QA-" + randomUUID();
  for (const status of ["CONFIRMED", "PENDING"]) {
    await query(
      "INSERT INTO reservations(store_id,table_id,guest_name,phone,start_at,end_at,party_size,status) VALUES($store,$id,$name,'+84900000000',UTC_TIMESTAMP()-INTERVAL 2 HOUR,UTC_TIMESTAMP()-INTERVAL 1 HOUR,1,$status)",
      { store, id, name, status },
    );
  }
  await expireBookings();
  await expireBookings();
  const rows = await query(
    "SELECT r.status FROM reservations r JOIN audit_logs a ON a.entity_id=r.id AND a.action='reservation.expire' WHERE r.guest_name=$name ORDER BY r.status",
    { name },
  );
  assert.deepEqual(rows.map((r) => r.status).sort(), ["EXPIRED", "NO_SHOW"]);
  process.env.CONTACT_NOTIFY_TO = "contact@example.test";
  const router = Router(),
    sent = [];
  router.use((req, res, next) => {
    req.store = store;
    res.ok = (data) => res.json({ data });
    next();
  });
  publicForms(router, {}, { sendMail: async (m) => sent.push(m) });
  server = createApp({ routes: router, log: () => {} }).listen(0, "127.0.0.1");
  await once(server, "listening");
  for (let i = 0; i < 9; i++) {
    const response = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/v1/contact",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          i
            ? {}
            : { name, emailOrPhone: "me@example.test", body: "QA message" },
        ),
      },
    );
    assert.equal(response.status, i === 8 ? 429 : i ? 422 : 200);
  }
  assert.equal(sent.length, 1);
  assert(!JSON.stringify(sent).includes(name));
  console.log("Expiry, no-show audit, contact throttle and test SMTP passed");
} finally {
  server?.close();
  await db.close();
}
