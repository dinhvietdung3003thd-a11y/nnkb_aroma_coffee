import { purgeChats } from "./modules/ai/chat.js";
import { bookingWorker } from "./modules/public/booking.js";
import { routes } from "./routes.js";
import { monitorDaily } from "./modules/notifications/daily.js";
import { startMail } from "./modules/notifications/email.js";
import { monitor } from "./workers/stock.js";
import { startReconciliation } from "./workers/reconcile.js";
import { attach } from "./sockets/orders.js";
import { Router } from "express";
import { authConfig } from "./config/auth.js";
import { createApp } from "./app.js";
import { db } from "./database/index.js";
const stopReconciliation = startReconciliation(process.env);
const stopChats = purgeChats();
const stopDaily = monitorDaily();
const stopMail = startMail(process.env);
const stopBookings = bookingWorker();
const stopStock = monitor();
const server = createApp({
  routes: routes(authConfig(process.env)).reduce(
    (router, [prefix, handler]) => router.use(prefix, handler),
    Router(),
  ),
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
