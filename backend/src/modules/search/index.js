import { dims } from "../ai/vector.js";
import { Client } from "@elastic/elasticsearch";
const env = process.env;
export const alias = env.ES_INDEX_ALIAS || "aroma-products";
if (!/^[a-z][a-z0-9-]{2,80}$/.test(alias)) throw Error("Invalid ES alias");
export const enabled = env.SEARCH_ES === "true";
export function connect() {
  if (
    !env.ES_PASSWORD ||
    !env.ES_USERNAME ||
    (env.NODE_ENV === "production" && !env.ES_URL?.startsWith("https://"))
  )
    throw Error("Missing secure ES settings");
  return new Client({
    node: env.ES_URL,
    auth: { username: env.ES_USERNAME, password: env.ES_PASSWORD },
    maxRetries: 0,
    requestTimeout: 3000,
  });
}
const keyword = { type: "keyword" };
const text = { type: "text", analyzer: "vi", search_analyzer: "vi_query" };
const long = { type: "long" };
export const mapping = {
  settings: {
    number_of_shards: 1,
    number_of_replicas: 0,
    analysis: {
      char_filter: {
        vietnamese: { type: "mapping", mappings: ["đ => d", "Đ => D"] },
      },
      filter: {
        menu: {
          type: "synonym_graph",
          synonyms: ["coffee, ca phe", "peach tea, tra dao"],
        },
      },
      analyzer: {
        vi: {
          type: "custom",
          tokenizer: "standard",
          char_filter: ["vietnamese"],
          filter: ["lowercase", "asciifolding"],
        },
        vi_query: {
          type: "custom",
          tokenizer: "standard",
          char_filter: ["vietnamese"],
          filter: ["lowercase", "asciifolding", "menu"],
        },
      },
    },
  },
  mappings: {
    dynamic: "strict",
    properties: {
      embedding: {
        type: "dense_vector",
        dims,
        index: true,
        similarity: "cosine",
      },
      embedding_model_version: keyword,
      store_id: keyword,
      product_id: keyword,
      category_id: keyword,
      code: keyword,
      unit: keyword,
      status: keyword,
      tags: keyword,
      ingredient_ids: keyword,
      allergen_ids: keyword,
      name: { ...text, fields: { raw: keyword } },
      description: text,
      category_name: text,
      ingredient_names: text,
      suggest: { type: "search_as_you_type", analyzer: "vi" },
      active: { type: "boolean" },
      source_version: long,
      updated_at: { type: "date" },
      min_price: long,
      max_price: long,
      popularity: long,
      variants: {
        type: "nested",
        properties: {
          variant_id: keyword,
          label: keyword,
          price_vnd: long,
          available: { type: "boolean" },
        },
      },
    },
  },
};
export async function createIndex(client, index) {
  await client.indices.create({ index, ...mapping }, { requestTimeout: 30000 });
  const analyze = async (text) =>
    (await client.indices.analyze({ index, analyzer: "vi", text })).tokens.map(
      (t) => t.token,
    );
  const a = await analyze("Cà phê sữa đá"),
    b = await analyze("ca phe sua da");
  if (a.join(" ") !== "ca phe sua da" || b.join(" ") !== a.join(" "))
    throw Error("Vietnamese analyzer mismatch");
  return a;
}
