import { query, one } from "../src/modules/auth/repository.js";
export async function people(t) {
  const ctx = await one(
    "SELECT id store FROM stores WHERE code='AROMA' FOR UPDATE",
    {},
    t,
  );
  if (
    !(await one(
      "SELECT id FROM loyalty_tiers WHERE store_id=$store LIMIT 1",
      ctx,
      t,
    ))
  )
    for (const [i, code] of ["Member", "Silver", "Gold", "Diamond"].entries())
      await query(
        "INSERT INTO loyalty_tiers(store_id,code,min_spend_vnd,benefit_json) VALUES($store,$code,$min,JSON_OBJECT('vndPerPoint',10000))",
        { ...ctx, code, min: [0, 1000000, 3000000, 10000000][i] },
        t,
      );
  await query(
    "INSERT INTO customers(store_id,user_id,tier_id,code,name) SELECT u.store_id,u.id,t.id,CONCAT('KH-',u.id),u.display_name FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id JOIN loyalty_tiers t ON t.store_id=u.store_id AND t.min_spend_vnd=0 WHERE u.store_id=$store AND r.code='CUSTOMER' AND NOT EXISTS(SELECT id FROM customers WHERE user_id=u.id)",
    ctx,
    t,
  );
  await query(
    "INSERT INTO employees(store_id,user_id,employee_code,name,position) SELECT u.store_id,u.id,CONCAT('NV-',u.id),u.display_name,MIN(r.name) FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE u.store_id=$store AND u.status='ACTIVE' AND r.code<>'CUSTOMER' AND NOT EXISTS(SELECT id FROM employees WHERE user_id=u.id) GROUP BY u.id",
    ctx,
    t,
  );
}
