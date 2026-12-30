import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { randomUUID } from "node:crypto";
test("P08 scan, staff acceptance, guest tracking and scoped receipt", async ({
  page,
  request,
  baseURL,
}) => {
  test.setTimeout(60000);
  let token;
  async function staff(path, data) {
    const r = await request.fetch("/api/v1/" + path, {
      headers: {
        Origin: baseURL,
        Authorization: "Bearer " + token,
        "Idempotency-Key": randomUUID(),
      },
      method: data ? "POST" : "GET",
      data,
    });
    expect(r.ok(), path + " " + r.status()).toBe(true);
    return (await r.json()).data;
  }
  token = (
    await staff("auth/login", {
      email: "owner@aroma.test",
      password: parseEnv(readFileSync(".env", "utf8")).DEV_OWNER_PASSWORD,
    })
  ).accessToken;
  const member = page.viewportSize().width === 360;
  if (member) {
    const email = randomUUID() + "@example.test",
      password = randomUUID() + "a8!";
    const registered = await request.post("/api/v1/auth/register", {
      headers: { Origin: baseURL },
      data: { email, password, displayName: "QA member" },
    });
    expect(registered.ok()).toBe(true);
    await page.goto("/account/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Đăng nhập" }).click();
    await expect(page.getByRole("heading", { name: "Hồ sơ" })).toBeVisible();
  }
  const table = (await staff("tables")).find((x) => x.status === "FREE");
  const s = await staff("tables/" + table.id + "/sessions", {});
  const path = "table-sessions/" + s.id;
  await page.goto("/qr/" + table.qrPublicCode);
  const enter = async () => {
    const { pin } = await staff(path + "/guest-code", { version: s.version });
    await page.getByLabel("Mã tại bàn").fill(pin);
    await page.getByRole("button", { name: "Xác nhận bàn" }).click();
  };
  await enter();
  await page.getByRole("combobox").first().fill("SP001");
  await page.getByRole("link", { name: "Cà phê sữa đá" }).click();
  await page.getByRole("button", { name: "Thêm vào giỏ" }).click();
  await page.getByRole("button", { name: /Gửi đơn tại bàn/ }).click();
  await expect(page.getByRole("heading", { name: "Chờ duyệt" })).toBeVisible();
  const code = await page.getByText(/^AC-/).innerText();
  const [o] = await staff("orders?code=" + code);
  const order = "orders/" + o.id;
  const item = (await staff(order)).items[0];
  await staff(order + "/confirm", { version: 1 });
  for (const [i, op] of ["start", "ready", "serve"].entries())
    await staff("order-items/" + item.id + "/" + op, { version: i + 2 });
  await expect(page.getByRole("button", { name: "Thanh toán QR" })).toBeVisible(
    { timeout: 10000 },
  );
  const shift =
    (await staff("shifts"))[0] ??
    (await staff("shifts/open", { openingCash: 0 }));
  const [bill] = await staff(order + "/bills/split", {
    version: 5,
    amounts: [Number(o.total)],
  });
  await staff("bills/" + bill.id + "/lock", { version: 1 });
  await staff("bills/" + bill.id + "/cash-payment", {
    billVersion: 2,
    shiftId: shift.id,
    tenderedVnd: Number(o.total),
  });
  await expect(page.getByText("Đã xác minh thanh toán")).toBeVisible({
    timeout: 10000,
  });
  await page.locator("summary").click();
  await expect(page.getByText(/Hóa đơn HD-/)).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await staff(order + "/complete", { version: (await staff(order)).version });
  await staff(path + "/close", { version: s.version });
  await page.reload();
  await expect(
    page.getByText(/Chưa có đơn trong phiên|hết hiệu lực/),
  ).toBeVisible();
  if (member) {
    await page.goto("/member");
    await expect(page.getByText(/Member · [1-9].* điểm/)).toBeVisible();
    await page.getByRole("tab", { name: "Đơn hàng" }).click();
    await expect(page.getByText(code, { exact: false })).toBeVisible();
    await page.getByRole("link", { name: "Đặt bàn" }).click();
    await page.getByLabel("Điện thoại").fill("0900111222");
    const start =
      Date.now() + 2 * 86400000 + Math.floor(Math.random() * 86400000);
    await page
      .getByLabel("Giờ đến")
      .fill(new Date(start).toISOString().slice(0, 16));
    await page
      .getByLabel("Giờ về")
      .fill(new Date(start + 3600000).toISOString().slice(0, 16));
    await page.getByRole("button", { name: "Gửi yêu cầu đặt bàn" }).click();
    await expect(page.getByText(/Đã gửi yêu cầu/)).toBeVisible();
    await page.getByRole("link", { name: "Tài khoản" }).click();
    await page.getByRole("tab", { name: "Đặt bàn" }).click();
    await expect(page.getByText(/2 khách/)).toBeVisible();
    await page.getByRole("link", { name: "Liên hệ" }).click();
    await page.getByLabel("Lời nhắn").fill("QA contact");
    await page.getByRole("button", { name: "Gửi lời nhắn" }).click();
    await expect(page.getByText(/Quán đã nhận/)).toBeVisible();
  }
});
