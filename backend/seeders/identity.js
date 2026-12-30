import { db } from "../src/database/index.js";
import { grants } from "../src/modules/auth/roles.js";
import bcrypt from "bcryptjs";
export async function seedIdentity(
  transaction,
  hash,
  email = "owner@aroma.test",
) {
  const sql = async (query, bind = {}) =>
    (await db.query(query, { transaction, bind }))[0];
  const [{ id: store }] = await sql(
    "SELECT id FROM stores WHERE code='AROMA' FOR UPDATE",
  );
  for (const code of grants.OWNER) {
    await sql(
      "INSERT INTO permissions(code,description) VALUES($code,$code) ON DUPLICATE KEY UPDATE code=code",
      { code },
    );
  }
  for (const [role, codes] of Object.entries(grants)) {
    await sql(
      "INSERT INTO roles(store_id,code,name) VALUES($store,$role,$role) ON DUPLICATE KEY UPDATE code=code",
      { store, role },
    );
    const [{ id }] = await sql(
      "SELECT id FROM roles WHERE store_id=$store AND code=$role",
      { store, role },
    );
    const [existing] = await sql(
      "SELECT id FROM role_permissions WHERE role_id=$id LIMIT 1",
      { id },
    );
    if (!existing) {
      for (const code of codes)
        await sql(
          "INSERT INTO role_permissions(store_id,role_id,permission_id) SELECT $store,$id,id FROM permissions WHERE code=$code",
          { store, id, code },
        );
    }
  }
  const [owner] = await sql(
    "SELECT u.id FROM users u JOIN user_roles ur ON u.id=ur.user_id JOIN roles r ON r.id=ur.role_id WHERE u.store_id=$store AND r.code='OWNER' LIMIT 1",
    { store },
  );
  if (!owner) {
    await sql(
      "INSERT INTO users(store_id,email,display_name,password_hash) VALUES($store,$email,'Aroma Owner',$hash)",
      { store, hash, email },
    );
    await sql(
      "INSERT INTO user_roles(store_id,user_id,role_id) SELECT $store,u.id,r.id FROM users u JOIN roles r ON r.store_id=u.store_id WHERE u.store_id=$store AND u.email=$email AND r.code='OWNER'",
      { store, email },
    );
  }
}
export async function devHash() {
  const password = process.env.DEV_OWNER_PASSWORD;
  if (!password || password.length < 16 || Buffer.byteLength(password) > 72)
    throw Error("Invalid development owner password");
  return bcrypt.hash(password, 12);
}
