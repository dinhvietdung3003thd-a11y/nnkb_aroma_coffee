import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { io } from "socket.io-client";
const url = "http://localhost:8080";
async function call(
  token,
  path,
  data,
  method = data ? "POST" : "GET",
  expected,
) {
  const res = await fetch(url + "/api/v1/" + path, {
    method,
    headers: {
      Origin: url,
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
      "Idempotency-Key": randomUUID(),
    },
    body: JSON.stringify(data),
  });
  assert(expected ? res.status === expected : res.ok, path + " " + res.status);
  if (!expected && res.status !== 204) return (await res.json()).data;
}
async function login(email, password) {
  return (await call("", "auth/login", { email, password })).accessToken;
}
const owner = await login("owner@aroma.test", process.env.DEV_OWNER_PASSWORD);
const roles = await call(owner, "roles?limit=100");
const accounts = [];
async function create(role) {
  const email = randomUUID() + "@aroma.test",
    password = randomUUID();
  const { id } = await call(owner, "users", {
    displayName: "QA " + role,
    email,
    password,
    roleIds: [roles.find((r) => r.code === role).id],
  });
  accounts.push(id);
  return login(email, password);
}
let socket;
try {
  const cashier = await create("CASHIER");
  for (const token of [cashier, await create("CUSTOMER")]) {
    await call(
      token,
      "ai/business/chat",
      { question: "Doanh thu" },
      "POST",
      403,
    );
    await call(token, "ai/ocr/jobs", undefined, "GET", 403);
  }
  await call(
    cashier,
    "refunds/1/approve",
    { version: 1, reason: "test" },
    "POST",
    403,
  );
  await call(cashier, "reconciliation-cases", undefined, "GET", 403);
  console.log("Cashier cannot approve refunds or view reconciliation");
  const waiter = await create("WAITER"),
    bar = await create("BARISTA");
  for (const q of ["bao cao", "khach"]) {
    const hits = await call(waiter, "search/global?q=" + encodeURIComponent(q));
    assert(
      !hits.some((r) =>
        [
          "report",
          "customer",
          "staff",
          "ingredient",
          "supplier",
          "invoice",
        ].includes(r.type),
      ),
    );
  }
  await call(
    waiter,
    "reports/revenue?from=2026-01-01&to=2026-01-02",
    undefined,
    "GET",
    403,
  );
  await call(waiter, "reports/export/1", undefined, "GET", 403);
  const notice = (await call(owner, "notifications")).items[0];
  if (notice)
    await call(
      waiter,
      "notifications/" + notice.id + "/read",
      {},
      "PATCH",
      404,
    );
  await call(bar, "orders", undefined, "GET", 403);
  await call(waiter, "kitchen/tickets", undefined, "GET", 403);
  const [product] = await call(waiter, "products?q=SP002");
  const [variant] = await call(
    waiter,
    "products/" + product.productId + "/variants",
  );
  const order = await call(waiter, "orders", {
    type: "TAKEAWAY",
    items: [{ productId: product.productId, variantId: variant.id, qty: 1 }],
  });
  const item = order.items[0].id;
  await call(waiter, "orders/" + order.id + "/confirm", { version: 1 });
  assert((await call(bar, "kitchen/tickets")).some((i) => i.id === item));
  await call(bar, "order-items/" + item + "/start", { version: 2 });
  await call(bar, "order-items/" + item + "/ready", { version: 3 });
  await call(
    bar,
    "order-items/" + item + "/serve",
    { version: 4 },
    "POST",
    403,
  );
  await call(waiter, "order-items/" + item + "/serve", { version: 4 });
  socket = io(url, {
    transports: ["websocket"],
    reconnection: false,
    extraHeaders: { Origin: url },
    auth: { token: bar },
  });
  await new Promise((resolve, reject) =>
    socket.once("connect", resolve).once("connect_error", reject),
  );
  const closed = new Promise((resolve) => socket.once("disconnect", resolve));
  await call(
    owner,
    "users/" + accounts.at(-1) + "/status",
    { version: 1, status: "DISABLED" },
    "PATCH",
  );
  accounts.pop();
  await call(bar, "kitchen/tickets", undefined, "GET", 401);
  const timeout = setTimeout(() => socket.close(), 20000);
  assert.equal(await closed, "io server disconnect");
  clearTimeout(timeout);
  console.log(
    "Waiter and barista fulfillment, forbidden routes, token and socket revocation passed",
  );
} finally {
  socket?.close();
  for (const id of accounts)
    await call(
      owner,
      "users/" + id + "/status",
      { version: 1, status: "DISABLED" },
      "PATCH",
    );
}
