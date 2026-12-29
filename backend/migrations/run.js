import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { db } from "../src/database/index.js";
const dir = new URL(".", import.meta.url);
// Advisory lock survives MySQL implicit DDL commits on this connection.
const conn = await db.connectionManager.getConnection({ type: "WRITE" });
const sql = (query, values = []) =>
  conn
    .promise()
    .execute(query, values)
    .then(([rows]) => rows);
try {
  const [lock] = await sql("SELECT GET_LOCK('aroma.schema',10) acquired");
  if (Number(lock.acquired) !== 1) throw Error("Migration busy");
  await sql(
    "CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(160) PRIMARY KEY, checksum CHAR(64) NOT NULL, applied_at DATETIME(6) DEFAULT CURRENT_TIMESTAMP(6))",
  );
  const applied = new Map(
    (await sql("SELECT name,checksum FROM schema_migrations")).map((r) => [
      r.name,
      r.checksum,
    ]),
  );
  const files = (await readdir(dir))
    .filter((f) => /^\d{3}-[a-z-]+\.sql$/.test(f))
    .sort();
  if ([...applied.keys()].some((name) => !files.includes(name)))
    throw Error("Missing migration");
  for (const name of files) {
    const text = (await readFile(new URL(name, dir), "utf8")).replaceAll(
      "\r\n",
      "\n",
    );
    const hash = createHash("sha256").update(text).digest("hex");
    if (applied.has(name)) {
      if (applied.get(name) !== hash) throw Error("Checksum mismatch " + name);
      continue;
    }
    // Static migration files may contain DDL unsupported by prepared statements.
    await conn.promise().query(text);
    await sql("INSERT INTO schema_migrations(name,checksum) VALUES(?,?)", [
      name,
      hash,
    ]);
    console.info("Applied", name);
  }
} finally {
  await db.connectionManager.destroyConnection(conn);
  await db.close();
}
