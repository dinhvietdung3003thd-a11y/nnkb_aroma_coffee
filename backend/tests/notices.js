import { daily } from "../src/modules/notifications/daily.js";
import { sendNext } from "../src/modules/notifications/email.js";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { one, query } from "../src/modules/auth/repository.js";
import {
  route,
  deliver,
  enqueue,
} from "../src/modules/notifications/dispatch.js";
if (process.env.NODE_ENV !== "development") throw Error("Development only");
const target = await one(
  "SELECT id actor,store_id store FROM users WHERE email='owner@aroma.test'",
);
const args = { ...target, event: randomUUID() };
await query(
  "INSERT INTO notifications(store_id,recipient_user_id,event_id,type,permission_code,payload_json,email_status,next_retry_at) VALUES($store,$actor,$event,'backup.failed','settings.manage',JSON_OBJECT('message','QA'),'PENDING',UTC_TIMESTAMP())",
  args,
);
const { id } = await one(
  "SELECT id FROM notifications WHERE event_id=$event",
  args,
);
try {
  const sent = [];
  await sendNext(
    { sendMail: async (m) => sent.push(m) },
    "noreply@example.test",
    id,
  );
  assert.equal(sent.length, 1);
  assert(!sent[0].text.includes("QA"));
  assert.equal(
    (
      await one("SELECT email_status state FROM notifications WHERE id=$id", {
        id,
      })
    ).state,
    "SENT",
  );
} finally {
  await query("DELETE FROM notifications WHERE id=$id AND event_id=$event", {
    id,
    ...args,
  });
}
const t = await db.transaction();
try {
  const { store, actor } = await one(
    "SELECT store_id store,id actor FROM users WHERE email='owner@aroma.test'",
    {},
    t,
  );
  const day = new Date("2037-01-01T13:00:00Z");
  const events = await daily(t, store, day);
  assert(events.length >= 2);
  assert.deepEqual(await daily(t, store, day), events);
  for (const event of events)
    assert.equal(
      Number(
        (
          await one(
            "SELECT COUNT(*) n FROM outbox_events WHERE event_id=$event",
            { event },
            t,
          )
        ).n,
      ),
      1,
    );
  const type = route("payment.updated", { status: "RECONCILIATION_REQUIRED" });
  const event = await enqueue(t, store, type, 1, "test");
  assert.equal(await enqueue(t, store, type, 1, "test"), event);
  const row = await one(
    "SELECT * FROM outbox_events WHERE event_id=$event",
    { event },
    t,
  );
  for (let i = 0; i < 2; i++) await deliver(t, row);
  const rows = await query(
    "SELECT recipient_user_id id FROM notifications WHERE event_id=$event",
    { event },
    t,
  );
  assert.equal(rows.filter((r) => r.id === actor).length, 1);
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
  const denied = await one(
    "SELECT COUNT(*) n FROM notifications n JOIN users u ON n.recipient_user_id=u.id WHERE n.event_id=$event AND NOT EXISTS(SELECT 1 FROM user_roles ur JOIN role_permissions rp ON rp.role_id=ur.role_id JOIN permissions p ON rp.permission_id=p.id WHERE ur.user_id=u.id AND p.code='payment.reconcile')",
    { event },
    t,
  );
  assert.equal(Number(denied.n), 0);
  console.log("T34 event & recipient dedupe, permission scope passed");
} finally {
  await t.rollback();
  await db.close();
}
