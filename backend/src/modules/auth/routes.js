import { Router } from "express";
import { parse } from "cookie";
import { rateLimit } from "express-rate-limit";
import nodemailer from "nodemailer";
import { authService } from "./service.js";
import { one, query, transaction, audit, byId } from "./repository.js";
import * as v from "./validator.js";
import { requireValue as check } from "./validator.js";
export function authRoutes(cfg, { deliver } = {}) {
  const router = Router();
  const auth = authService(cfg);
  const limit = rateLimit({
    windowMs: 900000,
    limit: 20,
    handler: () => {
      throw new v.ApiError(429, "RATE_LIMIT", "Vui lòng thử lại sau");
    },
  });
  const cookie = {
    httpOnly: true,
    sameSite: "strict",
    secure: cfg.COOKIE_SECURE === "true",
    path: "/api/v1/auth",
  };
  const mail = cfg.SMTP_URL && nodemailer.createTransport(cfg.SMTP_URL);
  const send =
    deliver ||
    (mail &&
      ((to, secret) =>
        mail.sendMail({
          to,
          from: process.env.SMTP_FROM,
          subject: "Aroma Coffee · Đặt lại mật khẩu",
          text: cfg.APP_BASE_URL + "/account/reset#" + secret,
        })));
  router.use(async (req, res, next) => {
    const store = await one(
      "SELECT id FROM stores WHERE code=$code AND status='ACTIVE'",
      { code: cfg.STORE_CODE },
    );
    check(store, 503, "NOT_READY", "Cửa hàng chưa sẵn sàng");
    req.ctx = {
      store: store.id,
      device: (req.get("user-agent") || "Unknown").slice(0, 100),
      requestId: res.locals.meta.requestId,
    };
    res.ok = (data, status = 200) =>
      res.status(status).json({ data, meta: res.locals.meta });
    res.session = ({ refresh, ...data }) => {
      res.cookie("refresh", refresh, { ...cookie, maxAge: 604800000 });
      res.ok(data);
    };
    next();
  });
  const body = (schema) => (req, res, next) => {
    req.data = schema.parse(req.body ?? {});
    next();
  };
  router.post("/register", limit, body(v.register), async (req, res) => {
    try {
      await auth.register(req.ctx, req.data);
    } catch (e) {
      if (e.name !== "SequelizeUniqueConstraintError") throw e;
    }
    res.ok({ message: "Hãy đăng nhập nếu tài khoản đã được tạo." }, 201);
  });
  router.post("/login", limit, body(v.login), async (req, res) =>
    res.session(await auth.login(req.ctx, req.data)),
  );
  router.post("/forgot-password", limit, body(v.forgot), async (req, res) => {
    check(send, 503, "MAIL_UNAVAILABLE", "Chưa cấu hình gửi thư");
    await auth
      .forgot(req.ctx, req.data.email, send)
      .catch(() =>
        console.error(
          JSON.stringify({
            action: "reset.delivery.failed",
            requestId: req.ctx.requestId,
          }),
        ),
      );
    res.ok({ message: "Nếu tài khoản hợp lệ, hãy kiểm tra email." }, 202);
  });
  router.post("/reset-password", limit, body(v.reset), async (req, res) => {
    await auth.change(req.ctx, req.data);
    res.status(204).end();
  });
  for (const path of ["/refresh", "/logout"])
    router.post(path, body(v.empty), async (req, res) => {
      const value = parse(req.headers.cookie || "").refresh;
      check(value);
      check(
        req.get("origin") === cfg.APP_BASE_URL &&
          req.get("x-csrf-token") === auth.csrf(value),
        403,
        "CSRF",
        "Yêu cầu không hợp lệ",
      );
      const result = await auth.rotate(req.ctx, value, path === "/logout");
      if (path === "/logout") {
        res.clearCookie("refresh", cookie);
        res.status(204).end();
      } else res.session(result);
    });
  router.use(async (req, res, next) => {
    req.ctx = await auth.authenticate(
      req.ctx,
      req.get("authorization")?.match(/^Bearer (.+)$/)?.[1],
    );
    check(
      req.ctx.user.permissions.includes("auth.self"),
      403,
      "FORBIDDEN",
      "Không đủ quyền",
    );
    next();
  });
  router.get("/me", (req, res) => res.ok(req.ctx.user));
  router.patch("/me", body(v.profile), async (req, res) => {
    await transaction(async (t) => {
      const { actor, store } = req.ctx;
      const user = await byId(actor, store, t);
      check(
        user.version === req.data.version,
        409,
        "STALE",
        "Hồ sơ đã thay đổi",
      );
      await query(
        "UPDATE users SET display_name=$name,version=version+1 WHERE id=$actor",
        { actor, name: req.data.displayName },
        t,
      );
      await audit(t, req.ctx, "auth.profile", actor, user, {
        changedFields: ["displayName"],
      });
    });
    res.ok({
      ...req.ctx.user,
      displayName: req.data.displayName,
      version: req.data.version + 1,
    });
  });
  router.post("/change-password", limit, body(v.change), async (req, res) => {
    await auth.change(req.ctx, req.data);
    res.clearCookie("refresh", cookie);
    res.status(204).end();
  });
  router.get("/sessions", async (req, res) =>
    res.ok(
      await query(
        "SELECT id, device,created_at AS createdAt,expires_at AS expiresAt, family_id=$family AS current FROM refresh_tokens WHERE user_id=$actor AND revoked_at IS NULL AND expires_at>UTC_TIMESTAMP() ORDER BY id DESC",
        req.ctx,
      ),
    ),
  );
  router.delete("/sessions/:id", async (req, res) => {
    const id = v.id.parse(req.params.id);
    await transaction(async (t) => {
      const { actor, store } = req.ctx;
      await byId(actor, store, t);
      const row = await one(
        "SELECT family_id FROM refresh_tokens WHERE id=$id AND user_id=$actor FOR UPDATE",
        { id, actor },
        t,
      );
      check(row, 404, "NOT_FOUND", "Không thấy phiên");
      await query(
        "UPDATE refresh_tokens SET revoked_at=UTC_TIMESTAMP() WHERE user_id=$actor AND family_id=$family AND revoked_at IS NULL",
        { actor, family: row.family_id },
        t,
      );
      await audit(t, req.ctx, "auth.revoke", actor);
    });
    res.status(204).end();
  });
  return router;
}
