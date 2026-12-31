import { opsRoutes } from "./modules/operations/routes.js";
import { forecastRoutes } from "./modules/forecast/routes.js";
import { businessRoutes } from "./modules/ai/business.js";
import { ocrRoutes } from "./modules/ocr/routes.js";
import { chatRoutes } from "./modules/ai/chat.js";
import { noticeRoutes } from "./modules/notifications/routes.js";
import { reportRoutes } from "./modules/reports/routes.js";
import { bookingRoutes } from "./modules/public/booking.js";
import { publicRoutes } from "./modules/public/routes.js";
import { peopleRoutes } from "./modules/people/routes.js";
import { inventoryRoutes } from "./modules/inventory/routes.js";
import { paymentRoutes } from "./modules/payments/routes.js";
import { orderRoutes } from "./modules/orders/routes.js";
import { searchRoutes } from "./modules/search/routes.js";
import { catalogRoutes } from "./modules/catalog/routes.js";
import { adminRoutes } from "./modules/auth/admin.js";
import { authRoutes } from "./modules/auth/routes.js";
export function routes(cfg) {
  return [
    ["/auth", authRoutes(cfg)],
    ["/ai/forecast", forecastRoutes(cfg)],
    ["/ai/business", businessRoutes(cfg)],
    ["/ai/ocr", ocrRoutes(cfg)],
    ["/ai", chatRoutes(cfg)],
    ["/public", publicRoutes(cfg)],
    ["/search", searchRoutes(cfg)],
    ["/", catalogRoutes(cfg)],
    ["/", orderRoutes(cfg)],
    ["/", paymentRoutes(cfg)],
    ["/", inventoryRoutes(cfg)],
    ["/", peopleRoutes(cfg)],
    ["/", bookingRoutes(cfg)],
    ["/", reportRoutes(cfg)],
    ["/", noticeRoutes(cfg)],
    ["/", opsRoutes(cfg)],
    ["/", adminRoutes(cfg)],
  ];
}
