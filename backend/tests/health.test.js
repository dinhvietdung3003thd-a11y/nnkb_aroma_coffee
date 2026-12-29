import { test, expect, vi } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
test("health has a server-assigned request id and safe logs", async () => {
  const log = vi.fn();
  const api = request(createApp({ log, probe: async () => {} }));
  for (const path of ["healthz", "readyz"]) {
    const r = await api
      .get("/api/v1/" + path + "?secret=private")
      .set("Authorization", "private")
      .expect(200);
    expect(r.body.meta.requestId).toBe(r.headers["x-request-id"]);
  }
  await api.get("/private").expect(404);
  expect(JSON.stringify(log.mock.calls)).not.toContain("private");
});
test("database failure affects only readiness", async () => {
  const api = request(
    createApp({
      probe: () => {
        throw Error("password");
      },
    }),
  );
  const r = await api.get("/api/v1/readyz").expect(503);
  expect(r.text).not.toContain("password");
  await api.get("/api/v1/healthz").expect(200);
});
test("reject malformed or oversized JSON", async () => {
  const api = request(createApp({}));
  await api.post("/").type("json").send("{").expect(400);
  await api
    .post("/")
    .send({ payload: "x".repeat(140000) })
    .expect(413);
});
