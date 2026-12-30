import assert from "node:assert/strict";
const origin = new URL(process.env.APP_BASE_URL);
assert.equal(origin.protocol, "https:");
for (const path of [
  "/",
  "/api/v1/readyz",
  "/api/v1/public/categories",
  "/api/v1/tables",
]) {
  const response = await fetch(new URL(path, origin), {
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, path.endsWith("tables") ? 401 : 200, path);
  assert.ok(response.headers.has("strict-transport-security"));
  if (path === "/") assert.match(await response.text(), /Aroma Coffee/);
  if (path.endsWith("readyz"))
    assert.equal((await response.json()).data.status, "ready");
  console.log(path, response.status);
}
