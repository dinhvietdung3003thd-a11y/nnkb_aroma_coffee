const common = "auth.self notification.read";
const counter =
  "product.read table.read order.create order.read order.update search.global";
const manage =
  "product.create product.update product.delete product.duplicate product.import product.export category.manage variant.manage table.manage reservation.manage order.cancel payment.refund payment.reconcile ingredient.manage recipe.manage stock.read stock.receive stock.issue stock.adjust stock.count supplier.manage purchase.manage customer.manage loyalty.manage promotion.manage employee.manage shift.reconcile report.read report.export ai.ocr ai.business ai.forecast";
const cashier =
  "payment.create payment.confirm invoice.read invoice.print shift.open shift.close customer.read";
const bar = "kitchen.read kitchen.update";
const split = (...groups) => [
  ...new Set([common, ...groups].join(" ").split(" ")),
];
export const grants = {
  CUSTOMER: split("order.own ai.chat"),
  BARISTA: split(bar),
  CASHIER: split(counter, cashier),
  WAITER: split(counter),
  MANAGER: split(counter, manage, cashier, bar),
  OWNER: split(
    counter,
    manage,
    cashier,
    bar,
    "order.own ai.chat audit.read settings.manage role.manage",
  ),
};
