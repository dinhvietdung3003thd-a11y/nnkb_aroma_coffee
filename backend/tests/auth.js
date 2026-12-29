import { adminRoutes } from "../src/modules/auth/admin.js";
import { randomUUID, randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { Router } from "express";
import { createApp } from "../src/app.js";
import { authRoutes } from "../src/modules/auth/routes.js";
import { db } from "../src/database/index.js";
import { query, one } from "../src/modules/auth/repository.js";
import { authConfig } from "../src/config/auth.js";
const secret = () => randomBytes(32).toString("hex");
const origin = "http://localhost:8080";
const cfg = authConfig({
  NODE_ENV: "test",
  APP_BASE_URL: origin,
  COOKIE_SECURE: "false",
  JWT_ACCESS_SECRET: secret(),
  JWT_REFRESH_SECRET: secret(),
});
let reset;
const routes = Router().use(
  "/auth",
  authRoutes(cfg, {
    deliver: async (_, key) => {
      reset = key;
    },
  }),
);
routes.use(adminRoutes(cfg));
const server = createApp({ routes, log: () => {} }).listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
const cred = { email: randomUUID() + "@example.test", password: secret() };
async function call(
  path,
  status,
  body,
  session = {},
  method = body ? "POST" : "GET",
) {
  const r = await fetch(
    "http://127.0.0.1:" + server.address().port + "/api/v1/auth/" + path,
    {
      method,
      headers: {
        "content-type": "application/json",
        origin,
        authorization: "Bearer " + session.accessToken,
        cookie: session.cookie || "",
        "x-csrf-token": session.csrfToken || "",
      },
      body: JSON.stringify(body),
    },
  );
  if (r.status !== status)
    throw Error(
      path +
        " expected " +
        status +
        " got " +
        r.status +
        " " +
        (await r.text()),
    );
  if (status === 204) return;
  const { data } = await r.json();
  if (data?.accessToken)
    return { ...data, cookie: r.headers.get("set-cookie").split(";")[0] };
  return data;
}
try {
  await call("register", 422, { ...cred, displayName: "Test", role: "OWNER" });
  await call("register", 201, { ...cred, displayName: "Test" });
  await call("login", 401, { ...cred, password: secret() });
  const a = await call("login", 200, cred);
  const me = await call("me", 200, undefined, a);
  assert(!me.permissions.includes("role.manage"));
  await call("refresh", 403, {}, { ...a, csrfToken: "" });
  const b = await call("refresh", 200, {}, a);
  await call("refresh", 401, {}, a);
  await call("me", 401, undefined, b);
  const c = await call("login", 200, cred);
  await call("me", 200, { displayName: "New", version: 1 }, c, "PATCH");
  await call("me", 409, { displayName: "Stale", version: 1 }, c, "PATCH");
  assert.equal((await call("sessions", 200, undefined, c)).length, 1);
  await call("../users", 403, undefined, c);
  const owner = await call("login", 200, {
    email: "owner@aroma.test",
    password: process.env.DEV_OWNER_PASSWORD,
  });
  const admin = await call("me", 200, undefined, owner);
  const roles = await call("../roles", 200, undefined, owner);
  const customer = roles.find((r) => r.code === "CUSTOMER");
  await call(
    "../users/" + admin.id + "/roles",
    409,
    { version: admin.version, roleIds: [customer.id] },
    owner,
    "PUT",
  );
  await call(
    "../users/" + admin.id + "/status",
    409,
    { version: admin.version, status: "DISABLED" },
    owner,
    "PATCH",
  );
  await call("../users", 200, undefined, owner);
  await call("../permissions?limit=100", 200, undefined, owner);
  await call("../audit-logs", 200, undefined, owner);
  const bar = roles.find((r) => r.code === "BARISTA");
  const staff = { email: randomUUID() + "@example.test", password: secret() };
  const employee = await call(
    "../users",
    201,
    { ...staff, displayName: "Test staff", roleIds: [bar.id] },
    owner,
  );
  const session = await call("login", 200, staff);
  const employeeProfile = await call("me", 200, undefined, session);
  assert(employeeProfile.permissions.includes("kitchen.read"));
  assert(!employeeProfile.permissions.includes("payment.confirm"));
  await call(
    "../users/" + employee.id + "/status",
    204,
    { version: employeeProfile.version, status: "DISABLED" },
    owner,
    "PATCH",
  );
  await call("me", 401, undefined, session);
  await call("login", 401, staff);
  const records = await call("../audit-logs", 200, undefined, owner);
  assert(!JSON.stringify(records).includes(staff.email));
  await call("logout", 204, {}, c);
  await call("me", 401, undefined, c);
  await call("forgot-password", 202, { email: cred.email });
  assert(reset);
  await query(
    "UPDATE password_reset_tokens SET expires_at=UTC_TIMESTAMP()-INTERVAL 1 MINUTE WHERE user_id=$id",
    { id: me.id },
  );
  await call("reset-password", 401, { token: reset, password: secret() });
  await call("forgot-password", 202, { email: cred.email });
  const password = secret();
  await call("reset-password", 204, { token: reset, password });
  await call("reset-password", 401, { token: reset, password });
  const d = await call("login", 200, { ...cred, password });
  await call(
    "change-password",
    204,
    { currentPassword: password, password: secret() },
    d,
  );
  await call("me", 401, undefined, d);
  assert(
    await one(
      "SELECT id FROM audit_logs WHERE actor_id=$id AND action='auth.reuse'",
      { id: me.id },
    ),
  );
  for (let i = 0; i < 5; i++) await call("login", 422, {});
  await call("login", 429, {});
  console.log(
    "Registration, auth, CSRF, reuse, sessions, profile, logout and reset passed",
  );
} finally {
  server.close();
  await db.close();
}
