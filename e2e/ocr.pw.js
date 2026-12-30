import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
test("P11 OCR compare source, mark total mismatch, save only", async ({
  page,
}) => {
  await page.goto("/account/login");
  await page.getByLabel("Email").fill("owner@aroma.test");
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(parseEnv(readFileSync(".env", "utf8")).DEV_OWNER_PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await page.getByRole("link", { name: "Đọc hóa đơn" }).click();
  await page
    .getByLabel("Chứng từ", { exact: true })
    .setInputFiles(".local/ocr.png");
  const upload = page.waitForResponse(
    (r) => r.url().endsWith("/ocr/jobs") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Đọc chứng từ" }).click();
  const id = (await (await upload).json()).data.jobId;
  await expect(
    page
      .locator(
        ".invoice .ant-select-selection-item,.invoice .ant-select-content",
      )
      .first(),
  ).toContainText("#" + id);
  const image = page.getByRole("img", { name: "Hóa đơn trang 1" });
  await expect(image).toBeVisible({ timeout: 15000 });
  await expect
    .poll(() => image.evaluate((el) => el.naturalWidth))
    .toBeGreaterThan(0);
  await page.locator(".scan-lines button").first().click();
  await expect(page.locator(".scan span")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  if (process.env.PW_REVIEW)
    await page.screenshot({
      path: ".local/invoice" + page.viewportSize().width + ".png",
      fullPage: true,
    });
  await page.getByLabel("Tổng hóa đơn (đ)").fill("1");
  await page.getByRole("button", { name: "Lưu đối chiếu" }).click();
  await expect(page.getByText(/Tổng hóa đơn không khớp/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Tạo đơn mua nháp" }),
  ).toBeDisabled();
});
