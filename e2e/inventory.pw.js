import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { randomUUID } from "node:crypto";
test("P06 inventory forms and ledger", async ({ page }) => {
  test.setTimeout(60000);
  await page.goto("/account/login");
  await page.getByLabel("Email").fill("owner@aroma.test");
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(parseEnv(readFileSync(".env", "utf8")).DEV_OWNER_PASSWORD);
  const button = (p, name) =>
    p.getByRole("button", { name, exact: true }).click();
  await button(page, "Đăng nhập");
  await page.getByRole("link", { name: "Kho và mua hàng" }).click();
  const tab = async (name) => {
    const btn = page.getByRole("tab", { name, exact: true });
    await btn.evaluate((el) => el.scrollIntoView({ inline: "center" }));
    await btn.press("Enter");
    await expect(page.getByRole("tabpanel")).toBeVisible();
  };
  await expect(page.getByText("Nhập kho").first()).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await tab("Nguyên liệu");
  const marker = "QA" + randomUUID().slice(0, 8);
  await button(page, "Thêm nguyên liệu");
  const modal = page.getByRole("dialog");
  await modal.getByLabel("Mã", { exact: true }).fill(marker);
  await modal.getByLabel("Tên", { exact: true }).fill(marker);
  await modal.getByLabel("Đơn vị gốc").click();
  await modal.getByLabel("Đơn vị gốc").press("Enter");
  await button(modal, "Lưu");
  await expect(modal).toHaveCount(0);
  await tab("Tồn kho");
  await page.getByPlaceholder("Lọc trong danh sách").fill(marker);
  const row = page.locator("tbody tr").filter({ hasText: marker });
  await button(row, "Nhập kho");
  await modal.getByLabel("Số lượng").fill("2");
  await modal.getByLabel("Đơn vị nếu khác đơn vị gốc").fill("kg");
  await modal.getByLabel("Giá mỗi đơn vị nhập").fill("100000");
  await modal.getByLabel("Mã lô").fill(marker);
  await modal.getByLabel("Lý do").fill("QA receipt");
  await button(modal, "Lưu");
  await expect(modal).toHaveCount(0);
  await expect(row).toContainText("2000");
  for (const name of [
    "Lô hàng",
    "Sổ kho",
    "Kiểm kê",
    "Công thức",
    "Nhà cung cấp",
    "Đơn mua",
  ])
    await tab(name);
  await expect(page.getByText("Lập đơn mua")).toBeVisible();
});
