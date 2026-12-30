import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
test("P11 assistant cites report and preserves range", async ({ page }) => {
  await page.goto("/account/login");
  await page.getByLabel("Email").fill("owner@aroma.test");
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(parseEnv(readFileSync(".env", "utf8")).DEV_OWNER_PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await page.getByRole("link", { name: "Hỏi báo cáo" }).click();
  const response = page.waitForResponse((r) =>
    r.url().endsWith("/business/chat"),
  );
  await page.getByRole("button", { name: "Doanh thu tuần này" }).click();
  const { data } = await (await response).json();
  await expect(page.locator(".report-answer")).toContainText("Doanh thu thuần");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  if (process.env.PW_REVIEW)
    await page.screenshot({
      path: ".local/business" + page.viewportSize().width + ".png",
      fullPage: true,
    });
  await page.getByRole("link", { name: /Mở báo cáo và xuất tệp/ }).click();
  await expect(page.getByLabel("Từ ngày")).toHaveValue(data.filters.from);
  await expect(page.getByLabel("Đến hết")).toHaveValue(
    new URLSearchParams(data.route.split("?")[1]).get("end"),
  );
});
