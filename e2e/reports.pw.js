import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

test("P09 dashboard, drilldown and report export", async ({ page }) => {
  test.setTimeout(60000);
  await page.goto("/account/login");
  await page.getByLabel("Email").fill("owner@aroma.test");
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(parseEnv(readFileSync(".env", "utf8")).DEV_OWNER_PASSWORD);
  const button = (p, name) =>
    p.getByRole("button", { name, exact: true }).click();
  const login = page.waitForResponse((r) => r.url().endsWith("/auth/login"));
  await button(page, "Đăng nhập");
  const access = (await (await login).json()).data.accessToken;
  async function api(path, data) {
    const res = await page.request.fetch("/api/v1/" + path, {
      method: data ? "POST" : "GET",
      data,
      headers: {
        Authorization: "Bearer " + access,
        "Idempotency-Key": crypto.randomUUID(),
        Origin: new URL(page.url()).origin,
      },
    });
    expect(res.ok(), path + " " + res.status()).toBeTruthy();
    return (await res.json()).data;
  }

  await page.getByRole("link", { name: "Báo cáo", exact: true }).click();

  const net = page.getByRole("button", { name: /Doanh thu thuần/ });
  await expect(net).toBeVisible();
  const before = await net.textContent();
  await button(page, "Tải lại");
  await expect(net).toHaveText(before);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await net.click();
  await expect(
    page.getByRole("columnheader", { name: "Doanh thu thuần" }),
  ).toBeVisible();
  const pending = page.waitForEvent("download");
  await button(page, "Xuất XLSX");
  const download = await pending;
  expect(download.suggestedFilename()).toBe("aroma-revenue.xlsx");
  expect(
    readFileSync(await download.path())
      .subarray(0, 2)
      .toString(),
  ).toBe("PK");
  await page.keyboard.press("Control+k");
  const modal = page.getByRole("dialog");
  await modal.getByRole("textbox").fill("loi nhuan");
  await modal.getByRole("link", { name: /Lợi nhuận/ }).click();
  await expect(
    page.getByRole("columnheader", { name: "Lãi gộp" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Thông báo/ }).click();
  const drawer = page.getByRole("dialog", { name: "Thông báo" });
  await expect(drawer).toBeVisible();
  const p = await api("public/products/sp001");
  const v = p.variants.find((x) => x.available);
  const order = await api("orders", {
    type: "TAKEAWAY",
    items: [{ productId: p.productId, variantId: v.id, qty: 1 }],
  });
  const target = drawer
    .getByRole("article")
    .filter({ hasText: "Có đơn mới chờ duyệt #" + order.id });
  try {
    await expect(target).toBeVisible({ timeout: 9000 });
    await target.getByRole("button", { name: "Đánh dấu đã đọc" }).click();
    await expect(target.getByRole("button")).toHaveCount(0);
    const inbox = await api("notifications");
    expect(
      inbox.items.find(
        (n) =>
          n.type === "order.created" &&
          String(n.payload.reference) === order.id,
      ).readAt,
    ).toBeTruthy();
  } finally {
    await api("orders/" + order.id + "/cancel", {
      version: 1,
      reason: "QA thông báo",
    });
  }
});
