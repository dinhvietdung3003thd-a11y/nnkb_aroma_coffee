import { randomUUID } from "node:crypto";
import { one, query } from "../src/modules/auth/repository.js";
export async function seedFloor(t) {
  const { id: store } = await one(
    "SELECT id FROM stores WHERE code='AROMA'",
    {},
    t,
  );
  if (
    await one(
      "SELECT id FROM areas WHERE store_id=$store LIMIT 1",
      { store },
      t,
    )
  )
    return;
  for (const [floor, name] of ["Sân vườn", "Trong nhà"].entries()) {
    await query(
      "INSERT INTO areas(store_id,name,floor,sort_order) VALUES($store,$name,$floor,$floor)",
      { store, name, floor },
      t,
    );
    const { id: area } = await one(
      "SELECT id FROM areas WHERE store_id=$store AND name=$name",
      { store, name },
      t,
    );
    for (let i = 1; i <= 10; i++) {
      const code = "B" + String(floor * 10 + i).padStart(2, "0");
      await query(
        "INSERT INTO tables(store_id,area_id,code,capacity,qr_public_code) VALUES($store,$area,$code,4,$qr)",
        { store, area, code, qr: randomUUID() },
        t,
      );
    }
  }
}
