import { people } from "./people.js";
import { seedInventory } from "./inventory.js";
import { seedFloor } from "./floor.js";
import { seedCatalog } from "./catalog.js";
import { seedIdentity, devHash } from "./identity.js";
import { db } from "../src/database/index.js";
if (!["development", "test"].includes(process.env.NODE_ENV))
  throw Error("Development only");
const hash = await devHash();
try {
  await db.transaction(async (transaction) => {
    await db.query(
      "INSERT INTO stores(code,name) VALUES ('AROMA','Aroma Coffee') ON DUPLICATE KEY UPDATE code=code",
      { transaction },
    );
    await db.query(
      "INSERT INTO system_settings(store_id,`key`,value_json) SELECT id,'checkout',JSON_OBJECT('prepay',false) FROM stores WHERE code='AROMA' ON DUPLICATE KEY UPDATE version=system_settings.version",
      { transaction },
    );
    await seedIdentity(transaction, hash);
    await people(transaction);
    await seedCatalog(transaction);
    await seedFloor(transaction);
    await seedInventory(transaction);
  });
} finally {
  await db.close();
}
