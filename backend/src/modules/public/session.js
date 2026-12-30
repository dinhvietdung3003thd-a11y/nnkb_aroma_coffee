import { authService } from "../auth/service.js";
import {
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import { one, query, transaction } from "../auth/repository.js";
import { id, requireValue as check, ApiError } from "../auth/validator.js";
import { conflict } from "../catalog/service.js";
import { staffAccess } from "../catalog/routes.js";
const audience = "aroma:table";
const verifyInput = z.strictObject({
  table: z.uuid(),
  pin: z.string().regex(/^\d{8}$/),
});
const key = (cfg) =>
  createHmac("sha256", cfg.JWT_ACCESS_SECRET).update(audience).digest();
const period = 300000;
const slot = () => Math.floor(Date.now() / period);
function pin(cfg, nonce, step) {
  const digest = createHmac("sha256", key(cfg))
    .update("pin:" + nonce + ":" + step)
    .digest();
  return String(digest.readUIntBE(0, 6) % 100000000).padStart(8, "0");
}
const valid = (value) =>
  check(
    value,
    401,
    "GUEST_SESSION",
    "Mã hoặc phiên bàn đã hết hiệu lực. Vui lòng hỏi nhân viên.",
  );
export async function issue(t, cfg, c, session, version) {
  const bind = {
    store: c.store,
    session,
    nonce: randomBytes(32).toString("hex"),
  };
  const row = await one(
    "SELECT version,token_hash nonce,expires_at expiresAt FROM table_sessions WHERE id=$session AND store_id=$store AND status='OPEN' AND expires_at>UTC_TIMESTAMP() FOR UPDATE",
    bind,
    t,
  );
  conflict(row && row.version === version);
  if (!row.nonce)
    await query(
      "UPDATE table_sessions SET token_hash=$nonce WHERE id=$session",
      bind,
      t,
    );
  const step = slot();
  return {
    pin: pin(cfg, row.nonce ?? bind.nonce, step),
    expiresAt: new Date(
      Math.min(new Date(row.expiresAt).getTime(), (step + 1) * period),
    ),
  };
}
export async function verify(t, cfg, store, data, customer = null) {
  const row = await one(
    "SELECT s.id,s.token_hash nonce,b.code,s.expires_at expiresAt FROM tables b JOIN table_sessions s ON s.active_table_key=b.id WHERE b.store_id=$store AND b.qr_public_code=$table AND s.status='OPEN' AND s.expires_at>UTC_TIMESTAMP() FOR UPDATE",
    { store, table: data.table },
    t,
  );
  valid(
    row?.nonce &&
      timingSafeEqual(
        Buffer.from(data.pin),
        Buffer.from(pin(cfg, row.nonce, slot())),
      ),
  );
  const exp = Math.min(
    Math.floor(new Date(row.expiresAt).getTime() / 1000),
    Math.floor(Date.now() / 1000) + 7200,
  );
  const token = jwt.sign(
    { store, session: row.id, nonce: row.nonce, exp, customer },
    key(cfg),
    { algorithm: "HS256", audience, jwtid: randomUUID() },
  );
  return { token, table: row.code, expiresAt: new Date(exp * 1000) };
}
export async function guest(t, cfg, store, bearer) {
  let claims;
  try {
    claims = jwt.verify(bearer?.match(/^Bearer (\S+)$/)?.[1], key(cfg), {
      algorithms: ["HS256"],
      audience,
    });
  } catch {
    valid(false);
  }
  valid(claims.store === store);
  const { session, nonce, jti } = claims;
  valid(
    await one(
      "SELECT id FROM table_sessions WHERE store_id=$store AND id=$session AND token_hash=$nonce AND status IN ('OPEN','WAITING_PAYMENT') AND expires_at>UTC_TIMESTAMP() FOR UPDATE",
      { store, session, nonce },
      t,
    ),
  );
  return {
    store,
    session,
    jti,
    actor: null,
    customer: claims.customer ?? null,
  };
}
export function staffPin(r, cfg) {
  r.post(
    "/table-sessions/:id/guest-code",
    staffAccess(cfg)("order.update"),
    async (req, res) => {
      const session = id.parse(req.params.id);
      const { version } = z
        .strictObject({ version: z.number().int().positive() })
        .parse(req.body);
      res.ok(
        await transaction((t) => issue(t, cfg, req.ctx, session, version)),
      );
    },
  );
}
export function guestAccess(r, cfg) {
  r.post(
    "/table-sessions/verify",
    rateLimit({
      windowMs: 300000,
      limit: 8,
      skipSuccessfulRequests: true,
      handler: () => {
        throw new ApiError(429, "RATE_LIMIT", "Thử lại sau 5 phút");
      },
    }),
    async (req, res) => {
      const data = verifyInput.parse(req.body);
      let customer = null;
      if (req.get("authorization")) {
        const c = await authService(cfg).authenticate(
          { store: req.store },
          req.get("authorization").replace(/^Bearer /, ""),
        );
        customer =
          (
            await one(
              "SELECT id FROM customers WHERE store_id=$store AND user_id=$actor",
              c,
            )
          )?.id ?? null;
      }
      res.ok(
        await transaction((t) => verify(t, cfg, req.store, data, customer)),
      );
    },
  );
  r.get("/table-sessions/current", async (req, res) => {
    await transaction((t) =>
      guest(t, cfg, req.store, req.get("authorization")),
    );
    res.ok({ active: true });
  });
}
