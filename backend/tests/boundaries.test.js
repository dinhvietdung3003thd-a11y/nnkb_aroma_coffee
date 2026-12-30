import { test, expect } from "vitest";
import { randomUUID } from "node:crypto";
import { filters } from "../src/modules/catalog/validator.js";
import { authConfig } from "../src/config/auth.js";
import { readFileSync } from "node:fs";
test("catalog sort accepts field keys only, labels remain search values", () => {
  expect(filters.safeParse({ sort: "productName desc" }).success).toBe(false);
  expect(filters.safeParse({ order: "nearest" }).success).toBe(false);
  const label = "L'été <Blend> & 50%";
  expect(filters.parse({ q: label }).q).toBe(label);
});
test("release requires secure cookies, origin and separate keys", () => {
  const cfg = {
    NODE_ENV: "production",
    COOKIE_SECURE: "true",
    APP_BASE_URL: "https://example.test",
    SMTP_URL: "smtps://smtp.invalid",
    JWT_ACCESS_SECRET: randomUUID(),
    JWT_REFRESH_SECRET: randomUUID(),
  };
  expect(authConfig(cfg).COOKIE_SECURE).toBe("true");
  for (const change of [
    { APP_BASE_URL: "http://example.test" },
    { COOKIE_SECURE: "false" },
    { JWT_REFRESH_SECRET: cfg.JWT_ACCESS_SECRET },
    { SMTP_URL: "" },
  ])
    expect(() => authConfig({ ...cfg, ...change })).toThrow();
});
test("HTML policy restricts script sources and framing", () => {
  const config = readFileSync("infra/nginx/default.conf", "utf8");
  expect(config).toContain("default-src 'self';");
  expect(config).toContain("frame-ancestors 'none'");
  expect(config).not.toContain("script-src 'unsafe-inline'");
});
