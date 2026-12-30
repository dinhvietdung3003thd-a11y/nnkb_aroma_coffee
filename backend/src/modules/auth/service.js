import { enroll } from "../people/loyalty.js";
import { randomBytes, randomUUID, createHmac } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import {
  audit,
  byId,
  byEmail,
  permissions,
  one,
  query,
  transaction,
} from "./repository.js";
import { requireValue as check } from "./validator.js";
const token = () => randomBytes(32).toString("hex");
const dummy = bcrypt.hashSync(token(), 12);
export const profile = async (u) => ({
  id: u.id,
  email: u.email,
  displayName: u.display_name,
  version: u.version,
  permissions: await permissions(u.id),
});
export function authService(cfg) {
  const hash = (value) =>
    createHmac("sha256", cfg.JWT_REFRESH_SECRET).update(value).digest("hex");
  const csrf = (value) => hash("csrf:" + value);
  const issue = async (ctx, user, t, family = randomUUID()) => {
    const refresh = token();
    await query(
      "INSERT INTO refresh_tokens(store_id,user_id,token_hash,family_id,expires_at,device) VALUES($store,$id,$hash,$family,UTC_TIMESTAMP()+INTERVAL 7 DAY,$device)",
      {
        store: ctx.store,
        id: user.id,
        hash: hash(refresh),
        family,
        device: ctx.device,
      },
      t,
    );
    const accessToken = jwt.sign(
      { sub: user.id, store: ctx.store, family, version: user.token_version },
      cfg.JWT_ACCESS_SECRET,
      {
        algorithm: "HS256",
        expiresIn: "15m",
        issuer: "aroma",
        audience: "web",
      },
    );
    return { refresh, accessToken, csrfToken: csrf(refresh) };
  };
  async function register(ctx, data) {
    const password = await bcrypt.hash(data.password, 12);
    await transaction(async (t) => {
      const role = await one(
        "SELECT id FROM roles WHERE store_id=$store AND code='CUSTOMER'",
        ctx,
        t,
      );
      check(role, 503, "NOT_READY", "Chưa cấu hình tài khoản");
      await query(
        "INSERT INTO users(store_id,email,password_hash,display_name) VALUES($store,$email,$password,$name)",
        {
          store: ctx.store,
          email: data.email,
          password,
          name: data.displayName,
        },
        t,
      );
      const { id } = await one(
        "SELECT id FROM users WHERE store_id=$store AND email=$email",
        { store: ctx.store, email: data.email },
        t,
      );
      await query(
        "INSERT INTO user_roles(store_id,user_id,role_id) VALUES($store,$id,$role)",
        { store: ctx.store, id, role: role.id },
        t,
      );
      await enroll(t, ctx, data.displayName, id);
      await audit(t, { ...ctx, actor: id }, "auth.register", id);
    });
  }
  async function login(ctx, data) {
    const u = await byEmail(data.email, ctx.store);
    const ok = await bcrypt.compare(data.password, u?.password_hash ?? dummy);
    check(ok && u?.status === "ACTIVE");
    return transaction(async (t) => {
      const current = await byId(u.id, ctx.store, t);
      check(
        current?.status === "ACTIVE" &&
          current.password_hash === u.password_hash,
      );
      await audit(t, { ...ctx, actor: u.id }, "auth.login", u.id);
      return issue(ctx, current, t);
    });
  }
  async function rotate(ctx, value, logout = false) {
    check(value);
    const key = hash(value);
    const info = await one(
      "SELECT user_id FROM refresh_tokens WHERE store_id=$store AND token_hash=$key",
      { store: ctx.store, key },
    );
    check(info);
    const result = await transaction(async (t) => {
      const u = await byId(info.user_id, ctx.store, t);
      const row = await one(
        "SELECT *,expires_at>UTC_TIMESTAMP() valid FROM refresh_tokens WHERE token_hash=$key FOR UPDATE",
        { key },
        t,
      );
      check(u?.status === "ACTIVE" && row);
      if (logout || row.revoked_at) {
        await query(
          "UPDATE refresh_tokens SET revoked_at=UTC_TIMESTAMP(6) WHERE user_id=$id AND family_id=$family AND revoked_at IS NULL",
          { id: u.id, family: row.family_id },
          t,
        );
        await audit(
          t,
          { ...ctx, actor: u.id },
          logout ? "auth.logout" : "auth.reuse",
          u.id,
        );
        return logout;
      }
      check(Number(row.valid));
      await query(
        "UPDATE refresh_tokens SET revoked_at=UTC_TIMESTAMP(6) WHERE id=$id",
        { id: row.id },
        t,
      );
      return issue(ctx, u, t, row.family_id);
    });
    check(result);
    return result;
  }
  async function authenticate(ctx, access) {
    let claims;
    try {
      claims = jwt.verify(access, cfg.JWT_ACCESS_SECRET, {
        algorithms: ["HS256"],
        issuer: "aroma",
        audience: "web",
      });
    } catch {
      check(false);
    }
    check(claims.store === ctx.store);
    const u = await one(
      "SELECT u.* FROM users u JOIN refresh_tokens r ON r.user_id=u.id WHERE u.store_id=$store AND u.id=$id AND u.status='ACTIVE' AND u.token_version=$version AND r.family_id=$family AND r.revoked_at IS NULL AND r.expires_at>UTC_TIMESTAMP()",
      {
        store: ctx.store,
        id: claims.sub,
        version: claims.version,
        family: claims.family,
      },
    );
    check(u);
    return {
      ...ctx,
      actor: u.id,
      tokenVersion: u.token_version,
      family: claims.family,
      user: await profile(u),
    };
  }
  async function forgot(ctx, email, deliver) {
    const user = await byEmail(email, ctx.store);
    if (user?.status !== "ACTIVE") return;
    const secret = token();
    await transaction(async (t) => {
      const locked = await byId(user.id, ctx.store, t);
      if (locked.status !== "ACTIVE") return;
      await query(
        "UPDATE password_reset_tokens SET used_at=UTC_TIMESTAMP() WHERE user_id=$id AND used_at IS NULL",
        { id: user.id },
        t,
      );
      await query(
        "INSERT INTO password_reset_tokens(store_id,user_id,token_hash,expires_at) VALUES($store,$id,$key,UTC_TIMESTAMP()+INTERVAL 15 MINUTE)",
        { store: ctx.store, id: user.id, key: hash(secret) },
        t,
      );
    });
    await deliver(user.email, secret);
  }
  async function change(ctx, data) {
    const key = data.token && hash(data.token);
    const id =
      ctx.actor ??
      (
        await one(
          "SELECT user_id FROM password_reset_tokens WHERE store_id=$store AND token_hash=$key",
          { key, store: ctx.store },
        )
      )?.user_id;
    check(id);
    const u = await byId(id, ctx.store);
    check(u?.status === "ACTIVE");
    if (!key)
      check(await bcrypt.compare(data.currentPassword, u.password_hash));
    const password = await bcrypt.hash(data.password, 12);
    await transaction(async (t) => {
      const locked = await byId(id, ctx.store, t);
      check(
        locked.status === "ACTIVE" && locked.password_hash === u.password_hash,
      );
      if (key)
        check(
          await one(
            "SELECT id FROM password_reset_tokens WHERE user_id=$id AND token_hash=$key AND used_at IS NULL AND expires_at>UTC_TIMESTAMP() FOR UPDATE",
            { id, key },
            t,
          ),
        );
      await query(
        "UPDATE password_reset_tokens SET used_at=UTC_TIMESTAMP() WHERE user_id=$id AND used_at IS NULL",
        { id },
        t,
      );
      await query(
        "UPDATE users SET password_hash=$password,token_version=token_version+1,version=version+1 WHERE id=$id",
        { id, password },
        t,
      );
      await query(
        "UPDATE refresh_tokens SET revoked_at=UTC_TIMESTAMP() WHERE user_id=$id AND revoked_at IS NULL",
        { id },
        t,
      );
      await audit(
        t,
        { ...ctx, actor: id },
        key ? "auth.reset" : "auth.change",
        id,
      );
    });
  }
  return { register, login, rotate, authenticate, csrf, forgot, change };
}
