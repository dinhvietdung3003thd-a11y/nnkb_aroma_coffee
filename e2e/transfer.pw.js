import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { randomUUID } from "node:crypto";
import {
  encode,
  decode,
  mime,
} from "../backend/src/modules/catalog/formats.js";

test("P02 import, commit and export four product formats", async ({ page }) => {
  test.setTimeout(120000);
  await page.goto("/account/login");
  await page.getByLabel("Email").fill("owner@aroma.test");
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(parseEnv(readFileSync(".env", "utf8")).DEV_OWNER_PASSWORD);
  const button = (root, name) =>
    root.getByRole("button", { name, exact: true }).click();
  await button(page, "Đăng nhập");
  await page.getByRole("link", { name: "Sản phẩm" }).click();
  const dialog = page.getByRole("dialog");
  const search = page.getByPlaceholder("Tìm tên, mã, mô tả");
  await expect(page.locator("tbody tr[data-row-key]")).toHaveCount(10);
  for (const format of ["xlsx", "csv", "json", "xml"]) {
    const code = "QA" + randomUUID().slice(0, 8).toUpperCase();
    const productName = "Trà đào & cam " + code;
    const now = new Date();
    const buffer = await encode(format, [
      {
        productId: "",
        productName,
        productType: "1",
        quantity: "0",
        unit: "ly",
        price: 30000,
        description: "Mẫu nhập",
        code,
        trackingMode: "STOCK",
        status: "DRAFT",
        version: 1,
        createDate: now,
        updateDate: now,
      },
    ]);
    await button(page, "Nhập sản phẩm");
    await dialog.getByRole("combobox").click();
    await page
      .locator(".ant-select-item-option:visible")
      .filter({ hasText: format })
      .click();
    await dialog
      .locator("input[type=file]")
      .setInputFiles({ name: "qa." + format, mimeType: mime[format], buffer });
    await expect(dialog.getByText("1/1 dòng hợp lệ")).toBeVisible();
    await dialog.getByRole("button", { name: /Nhập dữ liệu$/ }).click();
    await expect(dialog).toBeHidden();
    await search.fill(code);
    await search.press("Enter");
    await expect(
      page.getByText(productName, { exact: true }).first(),
    ).toBeVisible();
    await button(page, "Xuất sản phẩm");
    const pending = page.waitForEvent("download");
    await button(dialog, "Xác nhận");
    const file = await pending;
    expect(file.suggestedFilename()).toBe("aroma-products." + format);
    const rows = await decode(format, readFileSync(await file.path()));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      Code: code,
      ProductName: productName,
      Status: "DRAFT",
    });
    expect(String(rows[0].Price)).toBe("30000");
    expect(rows[0].ProductID).toBeTruthy();
    await expect(dialog).toBeHidden();
  }
});
