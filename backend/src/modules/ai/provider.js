import { createHash } from "node:crypto";
import { z } from "zod";
import { transaction, one, query } from "../auth/repository.js";

const positive = z.coerce.number().int().positive().max(100000000);
const config = z.object({
  LLM_URL: z.url().refine((v) => v.startsWith("https://")),
  LLM_MODEL: z.string().min(1).max(100),
  LLM_API_KEY: z.string().min(1),
  AI_MAX_TOKENS: positive.max(2048),
  AI_REQUEST_TIMEOUT: positive.max(10000),
  AI_DAILY_BUDGET: positive,
  AI_USER_BUDGET: positive,
  AI_COST_PER_MILLION: z.coerce.number().nonnegative().finite(),
});
export const enabled = (feature, env = process.env) =>
  ["CHAT", "BUSINESS", "NL_SEARCH", "OCR", "FORECAST"].includes(feature) &&
  env["AI_" + feature] === "true";
const hash = (v) => createHash("sha256").update(v).digest("hex");
async function reserve({ store, scope }, amount, cfg) {
  if (!store || !scope) throw Error("scope");
  return transaction(async (t) => {
    const { day } = await one(
      "SELECT DATE(UTC_TIMESTAMP()+INTERVAL 7 HOUR) day",
      {},
      t,
    );
    for (const [key, limit] of [
      ["store", cfg.AI_DAILY_BUDGET],
      ["actor:" + scope, cfg.AI_USER_BUDGET],
    ]) {
      const b = { store, day, key: hash(key), amount };
      await query(
        "INSERT INTO ai_budgets(store_id,business_day,scope_hash) VALUES($store,$day,$key) ON DUPLICATE KEY UPDATE reserved_tokens=reserved_tokens",
        b,
        t,
      );
      const where =
        " WHERE store_id=$store AND business_day=$day AND scope_hash=$key";
      const row = await one(
        "SELECT reserved_tokens n FROM ai_budgets" + where + " FOR UPDATE",
        b,
        t,
      );
      if (Number(row.n) + amount > limit) throw Error("quota");
      await query(
        "UPDATE ai_budgets SET reserved_tokens=reserved_tokens+$amount" + where,
        b,
        t,
      );
    }
  });
}

// Only preselected vocabulary tokens may leave the service.
const concepts = z
  .array(
    z.enum([
      "tea",
      "coffee",
      "fruit",
      "milk",
      "cake",
      "refreshing",
      "sweet",
      "less",
      "cold",
      "hot",
      "strong",
      "light",
      "exclude",
      "available",
      "cheapest",
      "expensive",
      "revenue",
      "profit",
      "orders",
      "today",
      "yesterday",
      "week",
      "month",
    ]),
  )
  .min(1)
  .max(32);
const tools = {
  CHAT: "searchProducts",
  NL_SEARCH: "searchProducts",
  BUSINESS: "readReport",
};
export function provider(
  env = process.env,
  request = fetch,
  log = (event) => console.info(JSON.stringify(event)),
) {
  let failures = 0,
    until = 0;
  return async (ctx, feature, input, schema) => {
    if (!enabled(feature, env) || !tools[feature] || Date.now() < until)
      return null;
    const parsed = config.safeParse(env),
      safe = concepts.safeParse(input);
    if (!parsed.success || !safe.success) return null;
    const cfg = parsed.data,
      start = Date.now();
    const event = {
      feature,
      model: cfg.LLM_MODEL,
      version: 1,
      tokens: null,
      cost: null,
    };
    let remote = false;
    try {
      const body = JSON.stringify({
        model: cfg.LLM_MODEL,
        max_tokens: cfg.AI_MAX_TOKENS,
        messages: [
          {
            role: "system",
            content:
              "Classify these menu or report concepts for " +
              tools[feature] +
              ". Return only supported fields grounded in the supplied concepts. Never invent amounts or IDs.",
          },
          { role: "user", content: JSON.stringify(safe.data) },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: tools[feature],
            strict: true,
            schema: z.toJSONSchema(schema),
          },
        },
      });
      // Reserve conservatively, including framing and failed requests.
      await reserve(
        ctx,
        Buffer.byteLength(body) + 256 + cfg.AI_MAX_TOKENS,
        cfg,
      );
      remote = true;
      const res = await request(cfg.LLM_URL, {
        method: "POST",
        body,
        redirect: "error",
        signal: AbortSignal.timeout(cfg.AI_REQUEST_TIMEOUT),
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + cfg.LLM_API_KEY,
        },
      });
      if (!res.ok) throw Error("provider");
      const data = await res.json();
      const usage = z
        .number()
        .int()
        .nonnegative()
        .safeParse(data.usage?.total_tokens);
      if (usage.success) {
        event.tokens = usage.data;
        event.cost = (event.tokens * cfg.AI_COST_PER_MILLION) / 1e6;
      }
      const result = schema.parse(JSON.parse(data.choices[0].message.content));
      failures = 0;
      return result;
    } catch (e) {
      event.error = remote
        ? "provider"
        : e.message === "quota"
          ? "quota"
          : "budget";
      if (remote && ++failures >= 3) {
        until = Date.now() + 30000;
        failures = 0;
      }
      return null;
    } finally {
      log({ ...event, latencyMs: Date.now() - start });
    }
  };
}
export const classify = provider();
