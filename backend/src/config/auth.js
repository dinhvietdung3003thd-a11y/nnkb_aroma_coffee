import { z } from "zod";
const schema = z.object({
  NODE_ENV: z.enum(["test", "development", "production"]),
  APP_BASE_URL: z.url(),
  COOKIE_SECURE: z.enum(["true", "false"]),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  SMTP_URL: z.string().optional(),
  STORE_CODE: z.string().default("AROMA"),
});
export function authConfig(env) {
  const cfg = schema.parse(env);
  const url = new URL(cfg.APP_BASE_URL);
  if (
    cfg.JWT_ACCESS_SECRET === cfg.JWT_REFRESH_SECRET ||
    url.origin !== cfg.APP_BASE_URL ||
    !["http:", "https:"].includes(url.protocol)
  )
    throw Error("Invalid auth configuration");
  if (
    cfg.NODE_ENV === "production" &&
    (url.protocol !== "https:" ||
      cfg.COOKIE_SECURE !== "true" ||
      !cfg.SMTP_URL?.startsWith("smtps://"))
  )
    throw Error("HTTPS, secure cookies and SMTP required");
  return cfg;
}
