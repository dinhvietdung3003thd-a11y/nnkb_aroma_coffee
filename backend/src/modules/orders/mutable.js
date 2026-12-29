import { one } from "../auth/repository.js";
import { conflict } from "../catalog/service.js";
export async function mutable(t, order) {
  conflict(
    order.payment_status === "UNPAID" &&
      !(await one(
        "SELECT id FROM bills WHERE order_id=$id AND status<>'VOID' LIMIT 1 FOR UPDATE",
        { id: order.id },
        t,
      )),
  );
}
