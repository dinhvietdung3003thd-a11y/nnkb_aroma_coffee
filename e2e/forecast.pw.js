import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
test("P12 forecasts, history and recommendations never place orders", async ({
  page,
}) => {
  test.setTimeout(90000);
  await page.goto("/account/login");
  await page.getByLabel("Email").fill("owner@aroma.test");
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill(parseEnv(readFileSync(".env", "utf8")).DEV_OWNER_PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await page.getByRole("link", { name: "Dự báo", exact: true }).click();
  const writes = [];
  page.on("request", (r) => {
    if (r.method() !== "GET" && r.url().includes("purchase-orders"))
      writes.push(r.url());
  });
  const run = page.waitForResponse(
    (r) =>
      r.url().endsWith("/forecast/runs") && r.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Chạy dự báo" }).click();
  const id = (await (await run).json()).data.id;
  const done = await page.waitForResponse(
    async (r) =>
      r.url().endsWith("/forecast/runs/" + id) &&
      (await r.json()).data.status === "SUCCEEDED",
    { timeout: 60000 },
  );
  const { data } = await done.json();
  expect(data.horizon).toBe(7);
  await expect(
    page.getByRole("heading", { name: "Nguyên liệu cần thêm" }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: /Số phần theo ngày/ }),
  ).toBeVisible();
  await page.getByText("So sánh sai số kiểm thử").click();
  await expect(page.getByText(/Trung bình 7 quan sát ·/)).toBeVisible();
  const plan = page.waitForResponse(
    (r) =>
      r.url().includes("/forecast/recommendations?") &&
      r.url().includes("safetyPct=10"),
  );
  await page.getByLabel("Dự phòng (%)").fill("10");
  await plan;
  await expect(page.getByText(/Hệ thống không tự tạo đơn/)).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(writes).toEqual([]);
  if (process.env.PW_REVIEW)
    await page.screenshot({
      path: ".local/forecast" + page.viewportSize().width + ".png",
      fullPage: true,
    });
});
