import { test, expect } from "@playwright/test";
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
test("Search menu and private dialog", async ({ page }) => {
  await page.goto("/menu");
  const input = page.getByRole("combobox").first();
  await input.fill("SP001");
  await expect(page.locator("article h2")).toHaveText("Cà phê sữa đá");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.goto("/account/login");
  await page.getByLabel("Email").fill("owner@aroma.test");
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(parseEnv(readFileSync(".env", "utf8")).DEV_OWNER_PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByRole("heading", { name: "Hồ sơ" })).toBeVisible();
  await page.keyboard.press("Control+k");
  const modal = page.getByRole("dialog");
  await modal.getByRole("textbox").fill("SP001");
  await modal.getByRole("link", { name: /SP001/ }).click();
  await expect(page.locator("tbody tr[data-row-key]")).toHaveCount(1);
});
