import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
const env = readFileSync(".env.example", "utf8").replace(
  /^(DEV_OWNER_PASSWORD|DB_PASSWORD|MYSQL_ROOT_PASSWORD|REDIS_PASSWORD|JWT_ACCESS_SECRET|JWT_REFRESH_SECRET|ES_PASSWORD|AI_SERVICE_TOKEN)=$/gm,
  (line) => line + randomBytes(32).toString("hex"),
);
writeFileSync(".env", env, { flag: "wx", mode: 0o600 });
