import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  chmodSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  rmdirSync,
} from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
const secret = () => randomBytes(32).toString("hex");
const project = "aroma-smoke-" + secret().slice(0, 12);
const root = resolve(".local", project);
mkdirSync(root, { recursive: true, mode: 0o700 });
const dir = resolve(root, "tls");
mkdirSync(dir);
chmodSync(dir, 0o755);
const env = {
  ...process.env,
  ...parseEnv(readFileSync(".env.example", "utf8")),
  NODE_ENV: "production",
  APP_BASE_URL: "https://127.0.0.1:18443",
  TLS_BIND: "127.0.0.1:18443",
  TLS_DIR: dir,
  RELEASE_TAG: project,
  OWNER_EMAIL: "smoke@example.test",
  SMTP_URL: "smtps://smtp.invalid",
  SMTP_FROM: "qa@example.test",
  NODE_EXTRA_CA_CERTS: resolve(dir, "fullchain.pem"),
};
for (const k of [
  "MYSQL_ROOT_PASSWORD",
  "DB_PASSWORD",
  "REDIS_PASSWORD",
  "JWT_ACCESS_SECRET",
  "JWT_REFRESH_SECRET",
  "OWNER_PASSWORD",
])
  env[k] = secret();
const run = (bin, args) => execFileSync(bin, args, { env, stdio: "inherit" });
run("openssl", [
  "req",
  "-x509",
  "-newkey",
  "rsa:2048",
  "-nodes",
  "-days",
  "1",
  "-subj",
  "/CN=localhost",
  "-addext",
  "subjectAltName=IP:127.0.0.1",
  "-keyout",
  resolve(dir, "privkey.pem"),
  "-out",
  env.NODE_EXTRA_CA_CERTS,
]);
// Test-only certificate in a private 0700 directory, mounted read-only.
chmodSync(resolve(dir, "privkey.pem"), 0o644);
chmodSync(env.NODE_EXTRA_CA_CERTS, 0o644);
const compose = (...args) =>
  run("docker", [
    "compose",
    "--env-file",
    ".env.example",
    "-p",
    project,
    "-f",
    "compose.yml",
    "-f",
    "compose.release.yml",
    ...args,
  ]);
compose("config", "-q");
try {
  compose("up", "-d", "--build", "--wait", "--wait-timeout", "180");
  const smoke = () => run(process.execPath, ["scripts/smoke.js"]);
  smoke();
  const previous = process.env.SMOKE_PREVIOUS_TAG;
  if (previous) {
    if (!/^[a-z0-9][a-z0-9_.-]{0,100}$/.test(previous))
      throw Error("Invalid previous tag");
    for (const tag of [previous, project]) {
      env.RELEASE_TAG = tag;
      console.log("Smoke release", tag);
      compose(
        "up",
        "-d",
        "--no-deps",
        "--no-build",
        "--pull",
        "never",
        "--wait",
        "backend",
        "worker",
      );
      compose(
        "up",
        "-d",
        "--no-deps",
        "--no-build",
        "--pull",
        "never",
        "--wait",
        "--force-recreate",
        "nginx",
      );
      smoke();
    }
  }
} catch (error) {
  compose("logs", "--tail", "10", "nginx");
  throw error;
} finally {
  compose("down", "--volumes");
  unlinkSync(resolve(dir, "privkey.pem"));
  unlinkSync(env.NODE_EXTRA_CA_CERTS);
  rmdirSync(dir);
  rmdirSync(root);
}
