import { z } from "zod";
export const modelVersion = "e5-small-q8-761b726d";
export const dims = 384;
const response = z.strictObject({
  modelVersion: z.literal(modelVersion),
  dims: z.literal(dims),
  vectors: z.array(
    z
      .array(z.number())
      .length(dims)
      .refine((v) => Math.abs(Math.hypot(...v) - 1) < 0.001),
  ),
});
export const hybrid = process.env.SEARCH_HYBRID === "true";
export async function vectors(texts, kind) {
  const { AI_SERVICE_URL, AI_SERVICE_TOKEN, EMBEDDING_MODEL } = process.env;
  if (!AI_SERVICE_TOKEN || EMBEDDING_MODEL !== modelVersion)
    throw Error("Embedding configuration");
  const r = await fetch(new URL("/v1/embeddings/batch", AI_SERVICE_URL), {
    method: "POST",
    redirect: "error",
    headers: {
      authorization: "Bearer " + AI_SERVICE_TOKEN,
      "content-type": "application/json",
    },
    signal: AbortSignal.timeout(kind === "query" ? 450 : 15000),
    body: JSON.stringify({ modelVersion, kind, texts }),
  });
  if (!r.ok) throw Error("Embedding unavailable");
  return response
    .extend({ vectors: response.shape.vectors.length(texts.length) })
    .parse(await r.json()).vectors;
}
export async function enrich(rows) {
  const docs = rows.map((r) => r.document).filter((d) => d.active);
  for (let i = 0; i < docs.length; i += 16) {
    const batch = docs.slice(i, i + 16);
    const values = await vectors(
      batch.map((d) =>
        [d.name, d.category_name, ...d.tags, d.description]
          .filter(Boolean)
          .join(" ")
          .slice(0, 512),
      ),
      "passage",
    );
    batch.forEach((doc, j) =>
      Object.assign(doc, {
        embedding: values[j],
        embedding_model_version: modelVersion,
      }),
    );
  }
}
