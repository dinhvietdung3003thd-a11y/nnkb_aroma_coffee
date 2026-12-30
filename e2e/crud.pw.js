import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";
test("Create edit detail delete and restore product", async ({ page }) => {
  await page.goto("/account/login");
  await page.getByLabel("Email").fill("owner@aroma.test");
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(parseEnv(readFileSync(".env", "utf8")).DEV_OWNER_PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await page.getByRole("link", { name: "Sản phẩm" }).click();
  await page.getByRole("button", { name: "Thêm sản phẩm" }).click();
  const dialog = page.getByRole("dialog");
  const code = "QA-" + randomUUID().slice(0, 8).toUpperCase();
  await dialog.locator("#code").fill(code);
  const label = "Cà phê " + code + " L'été <Blend> 50%";
  await dialog.locator("#productName").fill(label);
  await dialog.locator("#price").fill("36000");
  await dialog.locator("#productType").click();
  await page
    .locator(".ant-select-item-option")
    .filter({ hasText: "Cà phê Việt" })
    .first()
    .click();
  await dialog.getByRole("button", { name: "Lưu" }).click();
  await expect(dialog).toBeHidden();
  const search = page.getByPlaceholder("Tìm tên, mã, mô tả");
  await search.fill(label);
  await search.press("Enter");
  const row = page.locator("tbody tr[data-row-key]").filter({ hasText: code });
  await expect(row.getByText(label, { exact: true })).toBeVisible();
  await expect(row.locator("blend")).toHaveCount(0);
  await search.fill(code);
  await search.press("Enter");
  await row.getByRole("button", { name: "Sửa" }).click();
  await dialog.locator("#price").fill("38000");
  await page.keyboard.press("Alt+s");
  await expect(dialog).toBeHidden();
  await expect(row.getByText("38.000 ₫")).toBeVisible();
  await row.getByRole("button", { name: "Cà phê " + code }).click();
  await expect(dialog.getByText("ProductID")).toBeVisible();
  await page.keyboard.press("Escape");
  await row.getByRole("button", { name: "Xóa" }).click();
  await dialog.getByRole("button", { name: "Xác nhận" }).click();
  await expect(row).toHaveCount(0);
  await page.getByRole("button", { name: "Thùng rác" }).click();
  await row.getByRole("button", { name: "Khôi phục" }).click();
  await dialog.getByRole("button", { name: "Xác nhận" }).click();
  await expect(row).toHaveCount(0);
  await page.getByRole("button", { name: "Về danh sách" }).click();
  await expect(row).toBeVisible();
});
