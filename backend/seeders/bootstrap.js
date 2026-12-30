import bcrypt from "bcryptjs";
import { db } from "../src/database/index.js";
import { one, query, transaction } from "../src/modules/auth/repository.js";
import { login } from "../src/modules/auth/validator.js";
import { seedIdentity } from "./identity.js";
import { people } from "./people.js";
try {
  if (process.env.NODE_ENV !== "production") throw Error("Release only");
  await transaction(async (t) => {
    await query(
      "INSERT INTO stores(code,name) VALUES ('AROMA','Aroma Coffee') ON DUPLICATE KEY UPDATE code=code",
      {},
      t,
    );
    const { id: store } = await one(
      "SELECT id FROM stores WHERE code='AROMA' FOR UPDATE",
      {},
      t,
    );
    if (
      await one(
        "SELECT id FROM users WHERE store_id=$store LIMIT 1",
        { store },
        t,
      )
    )
      return;
    const result = login.safeParse({
      email: process.env.OWNER_EMAIL,
      password: process.env.OWNER_PASSWORD,
    });
    if (!result.success || result.data.password.length < 20)
      throw Error("First boot requires owner credentials");
    await query(
      "INSERT INTO system_settings(store_id,`key`,value_json) VALUES($store,'checkout',JSON_OBJECT('prepay',false)) ON DUPLICATE KEY UPDATE version=version",
      { store },
      t,
    );
    await seedIdentity(
      t,
      await bcrypt.hash(result.data.password, 12),
      result.data.email,
    );
    await people(t);
  });
} finally {
  await db.close();
}
