import { db } from "../database/index.js";
import { connect } from "../modules/search/index.js";
import { rebuild } from "../modules/search/rebuild.js";
const es = connect();
try {
  console.log(await rebuild(es));
} finally {
  await es.close();
  await db.close();
}
