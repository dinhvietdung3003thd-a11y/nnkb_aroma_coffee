import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
const secret = () => randomBytes(32).toString("hex");
const project = "aroma-coverage-" + secret().slice(0, 12);
const env = {
  ...process.env,
  ...parseEnv(readFileSync(".env.example", "utf8")),
};
for (const k of [
  "MYSQL_ROOT_PASSWORD",
  "DB_PASSWORD",
  "REDIS_PASSWORD",
  "JWT_ACCESS_SECRET",
  "JWT_REFRESH_SECRET",
  "DEV_OWNER_PASSWORD",
])
  env[k] = secret();
const compose = (...args) =>
  execFileSync(
    "docker",
    ["compose", "--env-file", ".env.example", "-p", project, ...args],
    { env, stdio: "inherit" },
  );
const tests =
  "database core-http identity auth catalog-schema products quote floor orders reservation payment-schema bills cash payos attempts webhook payment-race stock-schema recipe stock-migrate stock po stock-race monitor promo guest booking reports notices business ocr-validation ocr-retry ocr-confirm demand recommend invariants"
    .split(" ")
    .map((n) => "backend/tests/" + n + ".js");
try {
  compose("build", "migrate");
  compose("up", "-d", "--wait", "mysql");
  compose("run", "--rm", "-T", "migrate");
  compose(
    "run",
    "--rm",
    "-T",
    "migrate",
    "node",
    "--test",
    "--test-concurrency=1",
    "--experimental-test-coverage",
    "--test-coverage-include=backend/src/modules/{auth,orders,inventory,payments}/*.js",
    ...tests,
  );
} finally {
  compose("down", "--volumes");
}
