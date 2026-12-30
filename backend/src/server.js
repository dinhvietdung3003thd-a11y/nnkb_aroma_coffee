import { forecastRoutes } from "./modules/forecast/routes.js";
import { businessRoutes } from "./modules/ai/business.js";
import { ocrRoutes } from "./modules/ocr/routes.js";
import { chatRoutes, purgeChats } from "./modules/ai/chat.js";
import { monitorDaily } from "./modules/notifications/daily.js";
import { noticeRoutes } from "./modules/notifications/routes.js";
import { startMail } from "./modules/notifications/email.js";
import { reportRoutes } from "./modules/reports/routes.js";
import { bookingRoutes, bookingWorker } from "./modules/public/booking.js";
import { publicRoutes } from "./modules/public/routes.js";
import { peopleRoutes } from "./modules/people/routes.js";
import { monitor } from "./workers/stock.js";
import { inventoryRoutes } from "./modules/inventory/routes.js";
import { startReconciliation } from "./workers/reconcile.js";
import { paymentRoutes } from "./modules/payments/routes.js";
import { attach } from "./sockets/orders.js";
import { orderRoutes } from "./modules/orders/routes.js";
import { searchRoutes } from "./modules/search/routes.js";
import { catalogRoutes } from "./modules/catalog/routes.js";
import { adminRoutes } from "./modules/auth/admin.js";
import { Router } from "express";
import { authConfig } from "./config/auth.js";
import { authRoutes } from "./modules/auth/routes.js";
import { createApp } from "./app.js";
import { db } from "./database/index.js";
const stopReconciliation = startReconciliation(process.env);
const stopChats = purgeChats();
const stopDaily = monitorDaily();
const stopMail = startMail(process.env);
const stopBookings = bookingWorker();
const stopStock = monitor();
const server = createApp({
  routes: Router()
    .use("/auth", authRoutes(authConfig(process.env)))
    .use("/ai/forecast", forecastRoutes(authConfig(process.env)))
    .use("/ai/business", businessRoutes(authConfig(process.env)))
    .use("/ai/ocr", ocrRoutes(authConfig(process.env)))
    .use("/ai", chatRoutes(authConfig(process.env)))
    .use("/public", publicRoutes(authConfig(process.env)))
    .use("/search", searchRoutes(authConfig(process.env)))
    .use(catalogRoutes(authConfig(process.env)))
    .use(orderRoutes(authConfig(process.env)))
    .use(paymentRoutes(authConfig(process.env)))
    .use(inventoryRoutes(authConfig(process.env)))
    .use(peopleRoutes(authConfig(process.env)))
    .use(bookingRoutes(authConfig(process.env)))
    .use(reportRoutes(authConfig(process.env)))
    .use(noticeRoutes(authConfig(process.env)))
    .use(adminRoutes(authConfig(process.env))),
  probe: () => db.query("SELECT id FROM stores LIMIT 1"),
}).listen(3000);
const stop = attach(server, authConfig(process.env));
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    stopChats();
    stopDaily();
    stopMail();
    stopBookings();
    stopStock();
    stopReconciliation();
    stop();
    server.close(() => db.close());
  });
