import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { randomUUID } from "node:crypto";
test("P07 member privacy, tiers and promotions", async ({ page }) => {
  test.setTimeout(60000);
  await page.goto("/account/login");
  await page.getByLabel("Email").fill("owner@aroma.test");
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(parseEnv(readFileSync(".env", "utf8")).DEV_OWNER_PASSWORD);
  const button = (p, name) =>
    p.getByRole("button", { name, exact: true }).click();
  await button(page, "Đăng nhập");
  await page.getByRole("link", { name: "Thành viên và ca làm" }).click();
  const tab = async (name) => {
    const btn = page.getByRole("tab", { name, exact: true });
    await btn.evaluate((el) => el.scrollIntoView({ inline: "center" }));
    await btn.press("Enter");
    await expect(page.getByRole("tabpanel")).toBeVisible();
  };

  const name = "QA" + randomUUID().slice(0, 8);
  const phone =
    "09" +
    String(parseInt(randomUUID().slice(0, 7), 16))
      .slice(-8)
      .padStart(8, "0");
  await button(page, "Thêm khách");
  const modal = page.getByRole("dialog");
  await modal.getByLabel("Tên khách").fill(name);
  await modal.getByLabel("Điện thoại").fill(phone);
  await button(modal, "Lưu");
  await expect(modal).toHaveCount(0);
  await expect(page.getByText("••••" + phone.slice(-4)).first()).toBeVisible();
  await expect(page.getByText(phone)).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await button(page, name);
  await expect(page.getByText("Đã chi", { exact: false })).toBeVisible();
  if (process.env.PW_REVIEW)
    await page.screenshot({
      animations: "disabled",
      path: ".local/people-" + page.viewportSize().width + ".png",
    });
  await page.keyboard.press("Escape");
  await tab("Hạng thành viên");
  await expect(page.getByText("Silver")).toBeVisible();
  await tab("Khuyến mãi");
  await button(page, "Tạo ưu đãi");
  await modal.getByLabel("Mã ưu đãi").fill(name);
  await modal.getByLabel("Mức giảm").fill("1000");
  await modal.getByLabel("Tổng lượt").fill("2");
  await modal.getByLabel("Bắt đầu").fill("2026-01-01T00:00");
  await modal.getByLabel("Kết thúc").fill("2028-01-01T00:00");
  await button(modal, "Lưu");
  await expect(modal).toHaveCount(0);
  await expect(
    page.getByRole("tabpanel").getByText(name.toUpperCase()),
  ).toBeVisible();

  await tab("Nhân viên");
  await expect(
    page.getByRole("tabpanel").getByText("NV-").first(),
  ).toBeVisible();
  await tab("Lịch làm");
  await button(page, "Phân ca");
  await expect(modal.getByLabel("Bắt đầu")).toBeVisible();
  await page.keyboard.press("Escape");
  await tab("Quỹ tiền mặt");
  await expect(
    page.getByRole("columnheader", { name: "Chênh lệch" }),
  ).toBeVisible();
});
