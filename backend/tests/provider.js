import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { provider } from "../src/modules/ai/provider.js";
import { db } from "../src/database/index.js";
import { one } from "../src/modules/auth/repository.js";
const ctx = {
  ...(await one("SELECT id store FROM stores WHERE code='AROMA'")),
  scope: randomUUID(),
};
const env = {
  AI_CHAT: "true",
  LLM_URL: "https://test.invalid",
  LLM_MODEL: "test",
  LLM_API_KEY: "sensitive",
  AI_MAX_TOKENS: 128,
  AI_DAILY_BUDGET: 100000000,
  AI_USER_BUDGET: 100000,
  AI_REQUEST_TIMEOUT: 20,
  AI_COST_PER_MILLION: 1,
};
const logs = [],
  schema = z.strictObject({ drink: z.literal("tea") });
let calls = 0,
  reply = { drink: "tea" };
const invoke = provider(
  env,
  async () => {
    calls++;
    return Response.json({
      choices: [{ message: { content: JSON.stringify(reply) } }],
      usage: { total_tokens: 10 },
    });
  },
  (e) => logs.push(e),
);
const run = (q = "tea") => invoke(ctx, "CHAT", [q], schema);
try {
  assert.equal(await run("0901234567"), null);
  assert.equal(await invoke(ctx, "OCR", ["tea"], schema), null);
  env.AI_USER_BUDGET = 1;
  assert.equal(await run(), null);
  assert.equal(calls, 0);
  env.AI_USER_BUDGET = 100000;
  assert.deepEqual(await run(), reply);
  reply = { drink: "tea", sql: "DROP" };
  for (let i = 0; i < 4; i++) assert.equal(await run(), null);
  assert.equal(calls, 4);
  assert.equal(logs[0].error, "quota");
  assert.equal(logs[1].tokens, 10);
  assert.doesNotMatch(JSON.stringify(logs), /sensitive|0901234567|DROP/);
  const slow = provider(
    env,
    (_, o) =>
      new Promise((resolve, reject) =>
        o.signal.addEventListener("abort", () => reject(Error("timeout"))),
      ),
    () => {},
  );
  assert.equal(await slow(ctx, "CHAT", ["tea"], schema), null);
  console.log("Budget, PII, tool schema, timeout, breaker OK");
} finally {
  await db.close();
}
