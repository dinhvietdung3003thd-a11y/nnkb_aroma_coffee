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
    const signed = page.waitForResponse(
      (r) => r.url().endsWith("/auth/login") && r.request().method() === "POST",
    );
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
    const codeOfSale = await page
      .locator(".ticket .tools b")
      .first()
      .innerText();
    await page.getByRole("link", { name: "Đơn hàng" }).click();
    await page.locator(".summary").filter({ hasText: codeOfSale }).click();
    await expect(page.getByText(marker)).toBeVisible();
    await page.locator("summary").click();
    await expect(page.getByText(/Món #.*Đã phục vụ/)).toBeVisible();
    if (page.viewportSize().width === 1280) {
      const token = (await (await signed).json()).data.accessToken;
      const create = async (path, data) => {
        const r = await page.request.post("/api/v1/" + path, {
          data,
          headers: {
            Authorization: "Bearer " + token,
            "Idempotency-Key": randomUUID(),
            Origin: new URL(page.url()).origin,
          },
        });
        expect(r.ok(), path + " " + r.status()).toBe(true);
        return (await r.json()).data;
      };
      const name = "QA" + marker.toUpperCase();
      await create("customers", { name });
      await create("promotions", {
        code: name,
        type: "FIXED",
        status: "ACTIVE",
        value: 1000,
        maxUsage: 1,
        startsAt: new Date(Date.now() - 60000).toISOString(),
        endsAt: new Date(Date.now() + 120000).toISOString(),
        rules: { membersOnly: true },
      });
      await page.getByRole("combobox", { name: "Thành viên" }).fill(name);
      await page
        .locator(".ant-select-item-option-content")
        .filter({ hasText: name })
        .click();
      await page.getByPlaceholder(/Mã ưu đãi/).fill(name);
      await button(page, "Áp dụng");
      await expect(page.getByText(/Giảm 1.000 .*Còn thu/)).toBeVisible();
    }
    await button(page, "Lập bill");
    await button(page, "Khóa bill");
    const input = page.getByLabel("Khách đưa");
    await expect(input).toBeVisible();
    const shift = page.locator('form[aria-label="Mở ca tại quầy"]');
    if (await shift.count()) {
      await shift.getByLabel("Tiền đầu ca").fill("100000");
      const opened = page.waitForResponse(
        (r) =>
          r.url().endsWith("/shifts/open") && r.request().method() === "POST",
      );
      await shift.locator('button[type="submit"]').click();
      expect((await opened).ok()).toBe(true);
      await expect(shift).toHaveCount(0);
    }
    await expect(
      page.getByRole("button", { name: "Xác nhận đã thu" }),
    ).toBeEnabled();
    if (page.viewportSize().width === 768) {
      let simulated = false;
      const fixture = {
        attemptId: "999999999",
        status: "PENDING",
        qrPayload: "QA-ONLY-NOT-PAYABLE",
        amountVnd: 35000,
        description: "QA ONLY",
      };
      await page.route("**/api/v1/orders/*/bills", async (route) => {
        const response = await route.fetch();
        const payload = await response.json();
        if (simulated) payload.data[0].attemptId = fixture.attemptId;
        await route.fulfill({ response, json: payload });
      });
      await page.route("**/api/v1/bills/*/payment-attempts", (route) => {
        simulated = true;
        fixture.expiresAt = new Date(Date.now() + 3200).toISOString();
        return route.fulfill({ json: { data: fixture } });
      });
      await page.route("**/api/v1/payment-attempts/999999999", (route) =>
        route.fulfill({ json: { data: fixture } }),
      );
      await page.getByText("QR payOS", { exact: true }).click();
      await button(page, "Tạo QR");
      await expect(page.locator("canvas")).toBeVisible();
      await expect(page.getByText(/Đã hết thời gian hiển thị/)).toBeVisible({
        timeout: 6000,
      });
      await expect(page.locator("canvas")).toHaveCount(0);
      simulated = false;
      await page.getByRole("link", { name: "Bán hàng" }).click();
      await page.getByRole("link", { name: "Đơn hàng" }).click();
      await page.locator(".summary").filter({ hasText: codeOfSale }).click();
    }
    await input.fill("100000");
    await button(page, "Xác nhận đã thu");
    await expect(page.getByRole("dialog", { name: /Đã thu / })).toBeVisible();
    await button(page, "OK");
    const pdf = page.waitForResponse((r) => r.url().includes("/pdf?width="));
    await button(page, "In / PDF");
    expect((await (await pdf).body()).subarray(0, 4).toString()).toBe("%PDF");
    await button(page, "Hoàn tất");
    await expect(
      page.locator(".ant-tag").filter({ hasText: "Hoàn tất" }),
    ).toBeVisible();
    await button(page, "← Quay lại");
    for (const name of ["Hóa đơn", "Giao dịch", "Hoàn tiền", "Đối soát"]) {
      await page.getByRole("tab", { name, exact: true }).click();
      await expect(
        page.getByRole("tabpanel").getByText("Sau", { exact: true }),
      ).toBeVisible();
    }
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
