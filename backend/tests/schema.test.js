import { test, expect } from "vitest";
import SwaggerParser from "@apidevtools/swagger-parser";
test("OpenAPI validates and operations default to private", async () => {
  const api = await SwaggerParser.validate("docs/openapi/v1.json");
  expect(api.security).toEqual([{ bearer: [] }]);
  expect(api.paths["/readyz"].get.responses["503"]).toBeDefined();
});
