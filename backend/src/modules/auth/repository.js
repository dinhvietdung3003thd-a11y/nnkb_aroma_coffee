import { db } from "../../database/index.js";
export const transaction = (work) => db.transaction(work);
export async function query(sql, bind = {}, transaction) {
  return (await db.query(sql, { bind, transaction }))[0];
}
export async function one(...args) {
  return (await query(...args))[0];
}
export const byId = (id, store, t) =>
  one(
    "SELECT * FROM users WHERE store_id=$store AND id=$id" +
      (t ? " FOR UPDATE" : ""),
    { id, store },
    t,
  );
export const byEmail = (email, store) =>
  one("SELECT * FROM users WHERE store_id=$store AND email=$email", {
    email,
    store,
  });
export async function permissions(id, t) {
  const rows = await query(
    "SELECT DISTINCT p.code FROM user_roles ur JOIN role_permissions rp ON rp.role_id=ur.role_id JOIN permissions p ON p.id=rp.permission_id WHERE ur.user_id=$id ORDER BY p.code",
    { id },
    t,
  );
  return rows.map((r) => r.code);
}
export async function audit(
  t,
  { store, actor = null, requestId },
  action,
  entityId,
  before = null,
  after = null,
) {
  const fields = [
    "status",
    "roleIds",
    "permissionIds",
    "version",
    "changedFields",
  ];
  const snapshot = (value) =>
    value
      ? JSON.stringify(
          Object.fromEntries(
            fields
              .filter((k) => Object.hasOwn(value, k))
              .map((k) => [k, value[k]]),
          ),
        )
      : null;
  await query(
    "INSERT INTO audit_logs(store_id,actor_id,action,entity_type,entity_id,request_id,before_json,after_json) VALUES($store,$actor,$action,$type,$entityId,$requestId,$before,$after)",
    {
      store,
      actor,
      action,
      type: action.startsWith("role.") ? "role" : "user",
      entityId,
      requestId,
      before: snapshot(before),
      after: snapshot(after),
    },
    t,
  );
}
