import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

test("P09 owner settings, health and jobs", async ({ page }, info) => {
  test.setTimeout(70000);
  expect((await page.request.get("/api/v1/admin/jobs")).status()).toBe(401);
  await page.goto("/account/login");
  await page.getByLabel("Email").fill("owner@aroma.test");
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(parseEnv(readFileSync(".env", "utf8")).DEV_OWNER_PASSWORD);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Đăng nhập");
  const first = page.waitForResponse((r) => r.url().endsWith("/settings"));
  await page.getByRole("link", { name: "Vận hành cửa hàng" }).click();
  const policy = (await (await first).json()).data;
  await expect(page.getByText("Tác vụ gần đây")).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  if (process.env.PW_REVIEW)
    await page.screenshot({
      path: ".local/ops" + info.project.name + ".png",
      fullPage: true,
    });
  const initial = await first;
  const headers = {
    Authorization: await initial.request().headerValue("authorization"),
    Origin: new URL(page.url()).origin,
  };
  try {
    const { prepay } = policy;
    const saved = page.waitForResponse(
      (r) => r.url().endsWith("/settings") && r.request().method() === "PATCH",
    );
    await click(prepay ? "Tắt trả trước" : "Cho phép trả trước");
    await click("Áp dụng");
    const r = await saved;
    await expect(
      page.getByRole("button", { name: "Áp dụng", exact: true }),
    ).toBeHidden();
    expect(r.status()).toBe(200);
    expect((await r.json()).data.prepay).toBe(!prepay);
    expect((await page.request.fetch(r.request())).status()).toBe(409);
    await expect(
      page.getByText(
        prepay
          ? "Chỉ thu sau khi đã phục vụ."
          : "Có thể thu sau khi xác nhận đơn.",
      ),
    ).toBeVisible();
  } finally {
    const current = (
      await (await page.request.get("/api/v1/settings", { headers })).json()
    ).data;
    if (current.prepay !== policy.prepay) {
      const reset = await page.request.patch("/api/v1/settings", {
        headers,
        data: { version: current.version, prepay: policy.prepay },
      });
      expect(reset.status()).toBe(200);
      expect((await reset.json()).data.prepay).toBe(policy.prepay);
      await page.reload();
      await expect(page.getByText("Tác vụ gần đây")).toBeVisible();
    }
  }
  if (process.env.PW_REINDEX === "true" && info.project.name === "360") {
    const requested = page.waitForResponse((r) =>
      r.url().endsWith("/search/reindex"),
    );
    await click("Lập lại chỉ mục");
    await click("Lập lại");
    const r = await requested;
    expect(r.status()).toBe(202);
    const { id } = (await r.json()).data;
    expect((await (await page.request.fetch(r.request())).json()).data.id).toBe(
      id,
    );
    await expect(
      page.locator(".operations li").filter({ hasText: "Lập chỉ mục #" + id }),
    ).toContainText("Hoàn tất", { timeout: 40000 });
  }
});
