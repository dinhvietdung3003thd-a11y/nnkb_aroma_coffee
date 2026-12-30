import { natural } from "../ai/natural.js";
import { enabled } from "../ai/provider.js";
import { fold } from "../catalog/validator.js";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { authService } from "../auth/service.js";
import { one, query } from "../auth/repository.js";
import { requireValue as check, ApiError } from "../auth/validator.js";
import { criteria, searchProducts } from "./search.js";
export function searchRoutes(cfg) {
  const router = Router();
  const auth = authService(cfg);
  router.use(
    rateLimit({
      windowMs: 60000,
      limit: 120,
      handler: () => {
        throw new ApiError(429, "RATE_LIMIT", "Thử lại sau");
      },
    }),
  );
  router.use(async (req, res, next) => {
    const store = await one(
      "SELECT id FROM stores WHERE code=$code AND status='ACTIVE'",
      { code: cfg.STORE_CODE },
    );
    check(store, 404, "NOT_FOUND", "Không tìm thấy cửa hàng");
    req.store = store.id;
    next();
  });
  for (const path of ["/products", "/suggestions"])
    router.get(path, async (req, res) => {
      const f = criteria.parse(req.query);
      if (path === "/suggestions") f.limit = Math.min(8, f.limit);
      const { data, meta } = await searchProducts(req.store, f);
      res.json({ data, meta: { ...meta, ...res.locals.meta } });
    });
  router.post("/natural", async (req, res) => {
    check(enabled("NL_SEARCH"), 404, "DISABLED", "Tìm kiếm tự nhiên đang tắt");
    const { data, meta } = await natural(
      { store: req.store, scope: req.ip },
      req.body,
    );
    res.json({ data, meta: { ...meta, ...res.locals.meta } });
  });
  router.get("/global", async (req, res) => {
    const ctx = await auth.authenticate(
      { store: req.store },
      req.get("authorization")?.match(/^Bearer (.+)$/)?.[1],
    );
    const can = (code) => ctx.user.permissions.includes(code);
    check(can("search.global"), 403, "FORBIDDEN", "Không đủ quyền");
    const { q } = criteria.parse({ q: req.query.q });
    check(q.length >= 2, 422, "QUERY_TOO_SHORT", "Nhập ít nhất hai ký tự");
    const data = [];
    if (can("report.read")) {
      for (const [id, label] of Object.entries({
        revenue: "Doanh thu",
        hourly: "Giờ cao điểm",
        orders: "Đơn hàng",
        refunds: "Hoàn tiền",
        payments: "Dòng tiền",
        methods: "Phương thức",
        products: "Món bán chạy",
        profit: "Lợi nhuận",
        inventory: "Tồn kho",
        suppliers: "Nhà cung cấp",
        shifts: "Ca làm",
        customers: "Khách hàng",
        employees: "Nhân viên",
        promotions: "Khuyến mãi",
      })) {
        if (fold("Báo cáo " + label).includes(fold(q)))
          data.push({ type: "report", id, label });
      }
    }
    if (can("product.read")) {
      const items = await searchProducts(
        req.store,
        criteria.parse({ q, limit: 8 }),
      );
      for (const item of items.data)
        data.push({
          type: "product",
          id: item.productId,
          label: item.productName,
          code: item.code,
        });
    }
    if (can("order.read")) {
      const rows = await query(
        "SELECT id,code,status label FROM orders WHERE store_id=$store AND LOCATE($q,code)>0 ORDER BY id DESC LIMIT 5",
        { store: req.store, q },
      );
      for (const row of rows) data.push({ type: "order", ...row });
    }
    for (const [name, table, permission] of [
      ["ingredient", "ingredients", "ingredient.manage"],
      ["supplier", "suppliers", "supplier.manage"],
    ]) {
      if (!can(permission)) continue;
      const rows = await query(
        "SELECT id,code,name label FROM " +
          table +
          " WHERE store_id=$store AND status='ACTIVE' AND (LOCATE($q,name)>0 OR LOCATE($q,code)>0) LIMIT 5",
        { store: req.store, q },
      );
      for (const row of rows) data.push({ type: name, ...row });
    }
    if (can("customer.read")) {
      const rows = await query(
        "SELECT id,code,name label FROM customers WHERE store_id=$store AND (LOCATE($q,name)>0 OR LOCATE($q,code)>0) LIMIT 5",
        { store: req.store, q },
      );
      for (const row of rows) data.push({ type: "customer", ...row });
    }
    if (can("invoice.read")) {
      const rows = await query(
        "SELECT id,invoice_no code,status label FROM invoices WHERE store_id=$store AND LOCATE($q,invoice_no)>0 LIMIT 5",
        { store: req.store, q },
      );
      for (const row of rows) data.push({ type: "invoice", ...row });
    }
    if (can("employee.manage")) {
      const users = await query(
        "SELECT id,display_name label FROM users WHERE store_id=$store AND status='ACTIVE' AND LOCATE($q,display_name)>0 AND EXISTS(SELECT 1 FROM user_roles ur JOIN roles r ON ur.role_id=r.id WHERE ur.user_id=users.id AND r.code<>'CUSTOMER') LIMIT 5",
        { store: req.store, q },
      );
      for (const u of users)
        data.push({ type: "staff", id: u.id, label: u.label });
    }
    res.json({ data, meta: res.locals.meta });
  });
  return router;
}
