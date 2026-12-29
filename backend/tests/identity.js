import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { db } from "../src/database/index.js";
import { grants } from "../src/modules/auth/roles.js";
try {
  const [rows] = await db.query(
    "SELECT r.code role_code,p.code permission FROM roles r JOIN role_permissions rp ON rp.role_id=r.id JOIN permissions p ON p.id=rp.permission_id JOIN stores s ON s.id=r.store_id WHERE s.code='AROMA'",
  );
  for (const [role, codes] of Object.entries(grants))
    assert.deepEqual(
      rows
        .filter((row) => row.role_code === role)
        .map((r) => r.permission)
        .sort(),
      [...codes].sort(),
    );
  const [users] = await db.query(
    "SELECT u.id,u.store_id,u.password_hash FROM users u JOIN user_roles ur ON u.id=ur.user_id JOIN roles r ON r.id=ur.role_id WHERE r.code='OWNER' AND u.email='owner@aroma.test'",
  );
  assert.equal(users.length, 1);
  assert(
    await bcrypt.compare(
      process.env.DEV_OWNER_PASSWORD,
      users[0].password_hash,
    ),
  );
  const t = await db.transaction();
  try {
    const sql = (q, bind = {}) => db.query(q, { transaction: t, bind });
    await sql("INSERT INTO stores(code,name) VALUES('FIXTURE','Other')");
    await sql(
      "INSERT INTO roles(store_id,code,name) SELECT id,'TEST','Test' FROM stores WHERE code='FIXTURE'",
    );
    await assert.rejects(
      sql(
        "INSERT INTO user_roles(store_id,user_id,role_id) SELECT $store,$user,id FROM roles WHERE code='TEST'",
        { store: users[0].store_id, user: users[0].id },
      ),
      (e) => e.original?.errno === 1452,
    );
    await sql(
      "INSERT INTO audit_logs(store_id,action,entity_type,request_id) VALUES($store,'TEST','test',UUID())",
      { store: users[0].store_id },
    );
    for (const q of [
      "UPDATE audit_logs SET action='ALTERED' WHERE action='TEST'",
      "DELETE FROM audit_logs WHERE action='TEST'",
    ])
      await assert.rejects(sql(q), (e) => e.original?.errno === 1644);
  } finally {
    await t.rollback();
  }
  console.log(
    "Six roles, bcrypt owner, tenant FK and audit immutability passed",
  );
} finally {
  await db.close();
}
