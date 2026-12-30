import { spawn, execFileSync } from "node:child_process";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
} from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { pipeline } from "node:stream/promises";
import { createGzip, createGunzip } from "node:zlib";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
const docker = (args, input, env = process.env) =>
  execFileSync("docker", args, {
    input,
    env,
    stdio: ["pipe", "pipe", "pipe"],
    timeout: 120000,
  })
    .toString()
    .trim();
const source = (service, cmd) => [
  "compose",
  "exec",
  "-T",
  service,
  "sh",
  "-ec",
  cmd,
];
const mysql =
  'MYSQL_PWD="$MYSQL_PASSWORD" mysql -NB -u"$MYSQL_USER" "$MYSQL_DATABASE"';
const sample =
  "SELECT COUNT(*),COALESCE(SUM(i.total_vnd),0),COALESCE(SUM(i.total_vnd<>b.total_vnd),0) FROM invoices i JOIN bills b ON i.bill_id=b.id;SELECT COUNT(*) FROM stock_balances WHERE reserved<0 OR on_hand<reserved;SELECT COUNT(*) FROM stores;";
const files =
  "find srv/storage invoices -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum | sha256sum";
const parts = {
  sql: source(
    "mysql",
    'MYSQL_PWD="$MYSQL_PASSWORD" exec mysqldump --single-transaction --quick --no-tablespaces --set-gtid-purged=OFF --hex-blob -u"$MYSQL_USER" "$MYSQL_DATABASE"',
  ),
  tar: source("backend", "cd / && tar cf - srv/storage invoices"),
};
const key = Buffer.from(process.env.BACKUP_KEY ?? "", "base64");
assert.equal(key.length, 32, "Provide a separate 32 byte base64 BACKUP_KEY");
const aad = (meta, name) =>
  Buffer.from(
    JSON.stringify([meta.id, meta.time, meta.check, meta.files, name]),
  );
async function capture() {
  const dir = resolve(process.env.BACKUP_DIR);
  const id = randomUUID(),
    tmp = join(dir, id + ".partial");
  await mkdir(tmp, { mode: 0o700 });
  const meta = {
    id,
    time: Date.now(),
    check: docker(source("mysql", mysql), sample),
    files: docker(source("backend", "cd / && " + files)),
    parts: {},
  };
  for (const [name, args] of Object.entries(parts)) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(aad(meta, name));
    const child = spawn("docker", args, {
      stdio: ["ignore", "pipe", "inherit"],
    });
    const [[code]] = await Promise.all([
      once(child, "close"),
      pipeline(
        child.stdout,
        createGzip(),
        cipher,
        createWriteStream(join(tmp, name), { mode: 0o600, flags: "wx" }),
      ),
    ]);
    assert.equal(code, 0);
    meta.parts[name] = {
      iv: iv.toString("hex"),
      tag: cipher.getAuthTag().toString("hex"),
    };
  }
  assert.equal(
    meta.files,
    docker(source("backend", "cd / && " + files)),
    "Files changed during capture",
  );
  assert.equal(
    meta.check,
    docker(source("mysql", mysql), sample),
    "Ledger changed during capture",
  );
  const nonce = randomBytes(12);
  const wrap = createCipheriv("aes-256-gcm", key, nonce);
  const payload = Buffer.concat([
    wrap.update(JSON.stringify(meta)),
    wrap.final(),
  ]);
  await writeFile(
    join(tmp, "manifest"),
    Buffer.concat([nonce, wrap.getAuthTag(), payload]),
    {
      mode: 0o600,
    },
  );
  const dest = join(dir, id);
  await rename(tmp, dest);
  console.log("Snapshot", id);
  if (process.argv[2] === "backup")
    docker(
      source("mysql", mysql),
      "INSERT INTO system_settings(store_id,`key`,value_json) SELECT id,'backup.lastSuccess',JSON_OBJECT('id','" +
        id +
        "') FROM stores WHERE status='ACTIVE' ON DUPLICATE KEY UPDATE value_json=JSON_OBJECT('id','" +
        id +
        "'),version=version+1;",
    );
  return dest;
}
async function restore(path) {
  const start = Date.now();
  const raw = await readFile(join(path, "manifest"));
  const unwrap = createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
  unwrap.setAuthTag(raw.subarray(12, 28));
  const meta = JSON.parse(
    Buffer.concat([unwrap.update(raw.subarray(28)), unwrap.final()]).toString(),
  );
  const id = docker(
    [
      "run",
      "--rm",
      "-d",
      "--network",
      "none",
      "--tmpfs",
      "/drill:rw,noexec,nosuid,size=1g",
      "-e",
      "MYSQL_ROOT_PASSWORD",
      "-e",
      "MYSQL_DATABASE=verify",
      "mysql:8.4",
      "--skip-log-bin",
    ],
    undefined,
    { ...process.env, MYSQL_ROOT_PASSWORD: randomBytes(32).toString("hex") },
  );
  assert.match(id, /^[a-f0-9]{64}$/);
  const exec = (cmd) => ["exec", "-i", id, "sh", "-ec", cmd];
  const sql =
    'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -h127.0.0.1 -uroot -NB verify';
  try {
    for (const name of Object.keys(parts)) {
      const { iv, tag } = meta.parts[name];
      const decipher = createDecipheriv(
        "aes-256-gcm",
        key,
        Buffer.from(iv, "hex"),
      );
      decipher.setAAD(aad(meta, name));
      decipher.setAuthTag(Buffer.from(tag, "hex"));
      const child = spawn("docker", exec("cat > /drill/" + name), {
        stdio: ["pipe", "ignore", "inherit"],
      });
      const [[code]] = await Promise.all([
        once(child, "close"),
        pipeline(
          createReadStream(join(path, name)),
          decipher,
          createGunzip(),
          child.stdin,
        ),
      ]);
      assert.equal(code, 0);
    }
    for (let n = 0; n < 90; n++) {
      try {
        docker(exec(sql), "SELECT 1;");
        break;
      } catch {
        await delay(1000);
      }
    }
    docker(exec(sql + " < /drill/sql"));
    const actual = docker(exec(sql), sample);
    assert.equal(actual, meta.check);
    const [invoice, negative, stores] = actual.split(/\r?\n/);
    assert.equal(invoice.split("\t")[2], "0");
    assert.equal(negative, "0");
    assert.ok(Number(stores) > 0);
    assert.equal(
      docker(exec("cd /drill && tar xf tar && " + files)),
      meta.files,
    );
    console.log({
      verified: true,
      invoices: Number(invoice.split("\t")[0]),
      restoreMs: Date.now() - start,
      snapshotAgeMs: start - meta.time,
    });
  } finally {
    docker(["stop", "-t", "15", id]);
  }
}
switch (process.argv[2]) {
  case "backup":
    await capture();
    break;
  case "verify":
    await restore(resolve(process.argv[3]));
    break;
  case "drill":
    await restore(await capture());
    break;
  default:
    throw Error("Expected backup, verify or drill");
}
