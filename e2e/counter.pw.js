import { io } from "socket.io-client";
import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { randomUUID } from "node:crypto";
async function login(page) {
  page.on("pageerror", (e) => console.log(e.message));
  page.on("response", (r) => {
    if (r.status() >= 400 && r.url().includes("/api/"))
      console.log(r.status(), r.url().split("?")[0]);
  });
  await page.goto("/account/login");
  await page.getByLabel("Email").fill("owner@aroma.test");
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(parseEnv(readFileSync(".env", "utf8")).DEV_OWNER_PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByRole("heading", { name: "Hồ sơ" })).toBeVisible();
}
const button = (p, name) =>
  p.getByRole("button", { name, exact: true }).click();
test("P04 POS and KDS realtime + resync", async ({ page, browser }) => {
  test.setTimeout(70000);
  const kitchen = await browser.newPage({ viewport: page.viewportSize() });
  try {
    let connection;
    await page.routeWebSocket("**/socket.io/**", (ws) => {
      connection = ws;
      ws.connectToServer();
    });
    await Promise.all([login(page), login(kitchen)]);
    await page.getByRole("link", { name: "Bán hàng" }).click();
    await kitchen.getByRole("link", { name: "Pha chế" }).click();
    for (const p of [page, kitchen]) {
      await expect(p.getByText("Trực tuyến", { exact: true })).toBeVisible({
        timeout: 10000,
      });
      expect(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
    await expect(page.locator(".tile").first()).toBeVisible();
    const free = page.locator(".tile.FREE").first();
    const code = await free.locator("strong").innerText();
    await free.click();
    await button(page, "Mở bàn");
    await button(page, "← Sơ đồ");
    const occupied = page.locator(".tile.OCCUPIED").filter({ hasText: code });
    await occupied.click();
    await button(page, "Đóng bàn");
    await button(page, "OK");
    await expect(occupied).toHaveCount(0);
    await button(page, "Mang đi");
    await page.locator(".tile").filter({ hasText: "SP001" }).click();
    const marker = randomUUID().slice(0, 8);
    await page.getByPlaceholder("Ví dụ, ít đá").fill(marker);
    await button(page, "Thêm vào giỏ");
    await button(page, "Tạo đơn");
    await button(page, "Gửi pha chế");
    const ticket = kitchen.locator(".ticket").filter({ hasText: marker });
    await button(ticket, "Bắt đầu");
    await expect(page.locator(".line").getByText("Đang làm")).toBeVisible();
    await connection.close();
    await expect(page.getByText("Đồng bộ định kỳ")).toBeVisible();
    await button(ticket, "Đã xong");
    await expect(ticket.getByText("Đã phục vụ")).toBeVisible();
    await expect(page.getByText("Trực tuyến")).toBeVisible({ timeout: 12000 });
    await expect(page.locator(".line").getByText("Sẵn sàng")).toBeVisible({
      timeout: 15000,
    });
    await button(page, "Đã phục vụ");
    await expect(ticket).toHaveCount(0);
    await page.getByRole("link", { name: "Đơn hàng" }).click();
    await page.locator(".summary").first().click();
    await expect(page.getByText(marker)).toBeVisible();
    await page.locator("summary").click();
    await expect(page.getByText(/Món #.*Đã phục vụ/)).toBeVisible();
  } finally {
    await kitchen.close();
  }
});

test("P04 deny anonymous socket", async ({ baseURL }) => {
  const socket = io(baseURL, {
    transports: ["websocket"],
    reconnection: false,
    extraHeaders: { Origin: baseURL },
    auth: { token: "invalid" },
  });
  try {
    const result = await new Promise((resolve) => {
      socket.on("connect", () => resolve("connected"));
      socket.on("connect_error", (e) => resolve(e.message));
    });
    expect(result).toBe("Unauthorized");
  } finally {
    socket.close();
  }
});
