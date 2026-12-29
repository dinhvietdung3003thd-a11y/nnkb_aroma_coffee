import { createApp } from "./app.js";
import { db } from "./database/index.js";
const server = createApp({
  probe: () => db.query("SELECT id FROM stores LIMIT 1"),
}).listen(3000);
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => server.close(() => db.close()));
