import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
test("Product table, shortcuts, column persistence and draft copies", async ({
  page,
}, info) => {
  test.setTimeout(60000);
  await page.goto("/account/login");
  await page.getByLabel("Email").fill("owner@aroma.test");
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(parseEnv(readFileSync(".env", "utf8")).DEV_OWNER_PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await page.getByRole("link", { name: "Sản phẩm" }).click();
  const rows = page.locator("tbody tr[data-row-key]");
  await expect(rows).toHaveCount(10);
  await page.screenshot({
    path: info.outputPath("catalog.png"),
    fullPage: true,
  });
  await page.keyboard.press("Alt+n");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.keyboard.press("Alt+f");
  const search = page.getByPlaceholder("Tìm tên, mã, mô tả");
  await expect(search).toBeFocused();
  await search.fill("ca phe sua da");
  await search.press("Enter");
  await expect(
    page.getByText("Cà phê sữa đá", { exact: true }).first(),
  ).toBeVisible();
  await search.fill("SP001");
  await search.press("Alt+n");
  await expect(dialog).toBeHidden();
  await search.press("Enter");
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole("checkbox").check();
  for (const key of ["e", "d", "h", "i", "x", "c"]) {
    await rows.first().getByRole("button", { name: "Sửa" }).focus();
    await page.keyboard.press("Alt+" + key);
    await expect(dialog).toBeVisible();
    if (key !== "c") {
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
  }
  await dialog.getByRole("button", { name: "Xác nhận" }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Hiển thị cột" }).click();
  await dialog.getByRole("checkbox", { name: "Đơn vị" }).check();
  await dialog.getByRole("button", { name: "Xác nhận" }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(
    page.getByRole("columnheader", { name: "Đơn vị" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Nhập sản phẩm" }).click();
  const sample = {
    Code: randomUUID().slice(0, 8),
    ProductName: "QA",
    ProductType: "1",
    Quantity: "1",
    Unit: "ly",
    Price: -1,
    Description: "",
    TrackingMode: "STOCK",
    Status: "DRAFT",
  };
  const format = dialog.getByRole("combobox");
  await format.click();
  await format.press("ArrowDown");
  await format.press("ArrowDown");
  await format.press("Enter");
  await expect(dialog.getByTitle("json", { exact: true })).toBeVisible();
  await dialog.locator("input[type=file]").setInputFiles({
    name: "invalid.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify([sample])),
  });
  await expect(dialog.getByText("0/1 dòng hợp lệ")).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Nhập dữ liệu" }),
  ).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: "Xuất sản phẩm" }).click();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Xác nhận" }).click();
  expect((await download).suggestedFilename()).toContain("aroma-products");
});
