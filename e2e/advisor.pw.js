import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
test("P10 chat, feedback, scoped history and natural menu", async ({
  page,
  request,
}) => {
  await page.goto("/menu");
  await page.getByText("Tìm bằng câu tự nhiên").click();
  await page
    .getByPlaceholder("Trà dưới 50k")
    .fill("đồ uống từ 30k đến 50k, không có cà phê");
  await page.getByPlaceholder("Trà dưới 50k").press("Enter");
  await expect(page.getByText(/Kết quả cho/)).toBeVisible();
  await expect(page.locator(".menu-list article").first()).toBeVisible();
  await expect(page.locator(".menu-list")).not.toContainText("Cà phê");
  await page.getByRole("link", { name: "Hỏi quầy" }).click();
  const response = page.waitForResponse((r) => r.url().endsWith("/ai/chat"));
  await page.getByLabel("Giá tối đa mỗi món").fill("50000");
  await page.getByRole("button", { name: "Trà đào" }).click();
  const { data } = await (await response).json();
  await expect(page.locator(".slip article").first()).toContainText("Trà đào");
  expect(data.cards.every((c) => c.available && c.price <= 50000)).toBe(true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  if (process.env.PW_REVIEW)
    await page.screenshot({
      path: ".local/ask" + page.viewportSize().width + ".png",
      fullPage: true,
    });
  const headers = { "X-Chat-Session": randomUUID() };
  const path = "/api/v1/ai/conversations/" + data.conversationId;
  expect((await request.get(path, { headers })).status()).toBe(404);
  expect(
    (
      await request.post("/api/v1/ai/feedback", {
        headers,
        data: { messageId: data.messageId, feedback: "helpful" },
      })
    ).status(),
  ).toBe(404);
  await page.getByRole("button", { name: "Hữu ích", exact: true }).click();
  await expect(page.getByText("Cảm ơn bạn đã nhận xét.")).toBeVisible();
  const key = await page.evaluate(() => sessionStorage.getItem("aroma.chat"));
  const history = await request.get(path, {
    headers: { "X-Chat-Session": key },
  });
  expect((await history.json()).data[0].feedback).toBe("helpful");
  await page.getByText("Chọn cỡ và topping →").first().click();
  await expect(
    page.getByRole("button", { name: "Thêm vào giỏ" }),
  ).toBeVisible();
  await expect(page.getByText("Giỏ (0)")).toBeVisible();
});
