import express from "express";
import helmet from "helmet";
import { randomUUID } from "node:crypto";
export function createApp({ probe, log = console.info }) {
  const app = express();
  app.disable("x-powered-by");
  app.use(helmet());
  app.use((req, res, next) => {
    const start = performance.now();
    res.locals.meta = { requestId: randomUUID() };
    res
      .set("X-Request-Id", res.locals.meta.requestId)
      .set("Cache-Control", "no-store");
    res.once("finish", () =>
      log(
        JSON.stringify({
          ...res.locals.meta,
          action: req.route?.path ?? "unknown",
          status: res.statusCode,
          duration: Math.round(performance.now() - start),
        }),
      ),
    );
    next();
  });
  app.use(express.json({ limit: "128kb" }));
  function failure(res, status, code, message) {
    res
      .status(status)
      .json({ error: { code, message, details: [] }, meta: res.locals.meta });
  }
  app.get("/api/v1/healthz", (_, res) =>
    res.json({ data: { status: "ok" }, meta: res.locals.meta }),
  );
  app.get("/api/v1/readyz", async (_, res) => {
    try {
      await probe();
    } catch {
      return failure(
        res,
        503,
        "DEPENDENCY_UNAVAILABLE",
        "Dịch vụ chưa sẵn sàng",
      );
    }
    res.json({ data: { status: "ready" }, meta: res.locals.meta });
  });
  app.use((_, res) =>
    failure(res, 404, "NOT_FOUND", "Không tìm thấy tài nguyên"),
  );
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err.type === "entity.too.large")
      return failure(res, 413, "TOO_LARGE", "Dữ liệu quá lớn");
    if (err.type === "entity.parse.failed")
      return failure(res, 400, "INVALID_JSON", "JSON không hợp lệ");
    failure(res, 500, "INTERNAL_ERROR", "Lỗi máy chủ");
  });
  return app;
}
