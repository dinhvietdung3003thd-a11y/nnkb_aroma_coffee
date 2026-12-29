import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
test("Customer account lifecycle and guard", async ({ page }) => {
  const email = randomUUID() + "@example.test";
  const password = randomUUID();
  await page.goto("/account/register");
  await page.getByLabel("Tên hiển thị").fill("Khách Aroma");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Tạo tài khoản" }).click();
  await expect(page.getByText(/Hãy đăng nhập/)).toBeVisible();
  await page.getByRole("link", { name: "Đăng nhập" }).click();
  await expect(page.getByRole("heading", { name: "Đăng nhập" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByRole("heading", { name: "Hồ sơ" })).toBeVisible();
  await page.goto("/account/users");
  await expect(page).toHaveURL(/profile$/);
  await page.getByRole("link", { name: "Thiết bị đăng nhập" }).click();
  await expect(page.getByText("Thiết bị này")).toBeVisible();
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(page).toHaveURL(/login$/);
});
test("Owner controls", async ({ page }) => {
  await page.goto("/account/login");
  await page.getByLabel("Email").fill("owner@aroma.test");
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(parseEnv(readFileSync(".env", "utf8")).DEV_OWNER_PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await page.getByRole("link", { name: "Vai trò và quyền" }).click();
  await expect(page.getByText("BARISTA").first()).toBeVisible();
  await page.getByRole("link", { name: "Nhân viên và tài khoản" }).click();
  await expect(
    page.getByRole("button", { name: "Tạo nhân viên" }),
  ).toBeVisible();
});
