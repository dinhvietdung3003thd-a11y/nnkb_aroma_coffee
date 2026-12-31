import { readFileSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
Object.assign(process.env, {
  DB_NAME: "docs",
  DB_USER: "docs",
  DB_PASSWORD: randomUUID(),
  DB_HOST: "localhost",
  DB_PORT: "3306",
  NODE_ENV: "test",
});
const { routes } = await import("../backend/src/routes.js");
const path = "docs/openapi/v1.json";
const doc = JSON.parse(readFileSync(path, "utf8"));
const active = new Set(["get /readyz", "get /healthz"]);
doc.components.securitySchemes.chatSession = {
  type: "apiKey",
  in: "header",
  name: "X-Chat-Session",
  description: "UUID riêng cho phiên tư vấn",
};
doc.components.securitySchemes.tableSession = {
  type: "http",
  scheme: "bearer",
  description: "Token bàn còn hiệu lực do public/table-sessions/verify cấp",
};
for (const [base, router] of routes({
  STORE_CODE: "AROMA",
  APP_BASE_URL: "http://localhost",
  JWT_ACCESS_SECRET: randomUUID(),
  JWT_REFRESH_SECRET: randomUUID(),
})) {
  for (const { route } of router.stack) {
    if (!route) continue;
    const url = ((base === "/" ? "" : base) + route.path).replace(
      /:(\w+)/g,
      "{$1}",
    );
    for (const method of Object.keys(route.methods)) {
      const key = method + " " + url;
      active.add(key);
      const entry = (doc.paths[url] ??= {});
      if (entry[method] && !entry[method]["x-route"]) continue;
      const params = [...url.matchAll(/{(\w+)}/g)].map(([, name]) => ({
        in: "path",
        name,
        required: true,
        schema: { type: "string" },
      }));
      const op = (entry[method] = {
        "x-route": true,
        tags: [url.split("/")[1]],
        parameters: params,
        responses: {
          "2XX": { description: "Thành công" },
          default: {
            description:
              "Lỗi xác thực, quyền, dữ liệu hoặc trạng thái nghiệp vụ",
          },
        },
      });
      if (base === "/public")
        op.security = /^\/public\/(orders|table-sessions\/current)/.test(url)
          ? [{ tableSession: [] }]
          : [];
      if (base === "/ai")
        op.security = url === "/ai/features" ? [] : [{ chatSession: [] }];
      if (url === "/search/natural") op.security = [];
      if (url === "/webhooks/payos") {
        op.security = [];
        op.description =
          "Bắt buộc chữ ký payOS trong JSON. Chỉ xử lý sau xác minh và chống trùng.";
      }
      if (["post", "put", "patch"].includes(method)) {
        const upload = key === "post /ai/ocr/jobs";
        const forecast = key === "post /ai/forecast/runs";
        op.requestBody = {
          required: upload || forecast,
          content: {
            [upload ? "multipart/form-data" : "application/json"]: {
              schema: upload
                ? {
                    type: "object",
                    required: ["file"],
                    properties: { file: { type: "string", format: "binary" } },
                  }
                : forecast
                  ? {
                      type: "object",
                      required: ["horizon"],
                      properties: {
                        horizon: { type: "integer", enum: [7, 14] },
                      },
                    }
                  : { type: "object" },
            },
          },
        };
        if (url === "/settings") {
          op.requestBody = {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  additionalProperties: false,
                  required: ["version", "prepay"],
                  properties: {
                    version: { type: "integer", minimum: 1 },
                    prepay: { type: "boolean" },
                  },
                },
              },
            },
          };
        }
        if (url === "/admin/search/reindex") {
          op.requestBody.required = true;
          op.requestBody.content[
            "application/json"
          ].schema.additionalProperties = false;
        }
        if (
          url === "/admin/search/reindex" ||
          upload ||
          forecast ||
          [
            "post /orders",
            "post /public/orders",
            "post /public/orders/{token}/checkout",
          ].includes(key)
        )
          params.push({
            in: "header",
            name: "Idempotency-Key",
            required: true,
            schema: { type: "string", format: "uuid" },
          });
      }
    }
  }
}
for (const [url, entry] of Object.entries(doc.paths))
  for (const m of Object.keys(entry))
    if (
      ["post", "get", "put", "patch", "delete"].includes(m) &&
      !active.has(m + " " + url)
    )
      throw Error("Stale " + m + " " + url);
const data = JSON.stringify(doc, null, 2) + "\n";
if (process.argv.includes("--check")) {
  if (data !== readFileSync(path, "utf8").replaceAll("\r\n", "\n"))
    throw Error("Run node scripts/api-docs.js");
} else writeFileSync(path, data);
console.log(active.size, "operations");
