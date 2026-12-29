import { connect, createIndex } from "../src/modules/search/index.js";
import { randomUUID } from "node:crypto";
const client = connect();
const index = "aroma-qa-" + randomUUID();
try {
  console.info("Analyzer:", await createIndex(client, index));
} finally {
  await client.indices.delete({ index, ignore_unavailable: true });
  await client.close();
}
