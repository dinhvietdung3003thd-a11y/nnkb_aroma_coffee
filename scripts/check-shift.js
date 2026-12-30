import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";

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

try {
  const token = await create("CASHIER");
  const employee = await call(owner, "employees", {
    code: randomUUID(),
    name: "QA Cash",
    position: "Thu ngân",
    status: "ACTIVE",
    userId: accounts[0],
  });
  const schedule = {
    employeeId: employee.id,
    startsAt: new Date(Date.now() - 60000).toISOString(),
    endsAt: new Date(Date.now() + 3600000).toISOString(),
  };
  const s = await call(owner, "work-schedules", schedule);
  await call(owner, "work-schedules", schedule, "POST", 409);
  await call(token, "work-schedules/" + s.id + "/in", { version: 1 });
  await call(token, "work-schedules/" + s.id + "/out", { version: 2 });
  const shift = await call(token, "shifts/open", { openingCash: 10000 });
  const path = "shifts/" + shift.id;
  await call(token, path + "/cash-movements", {
    type: "OUT",
    amount: 5000,
    reason: "QA test",
    version: 1,
  });
  const result = await call(token, path + "/close", {
    countedCash: 4999,
    reason: "QA test",
    version: 2,
  });
  assert.equal(result.variance, "-1");
  await call(
    token,
    path + "/review",
    { reason: "QA test", version: 3 },
    "POST",
    403,
  );
  await call(owner, path + "/review", { reason: "QA test", version: 3 });
  console.log(
    "P07 staff, overlap, attendance, close and independent review OK",
  );
} finally {
  for (const id of accounts)
    await call(
      owner,
      "users/" + id + "/status",
      { version: 1, status: "DISABLED" },
      "PATCH",
    );
}
