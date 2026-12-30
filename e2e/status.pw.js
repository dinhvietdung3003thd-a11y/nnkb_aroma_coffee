import { expect, test } from "@playwright/test";
import { pathToFileURL } from "node:url";
test("Live status and retry", async ({ page }) => {
  await page.goto("/status");
  await expect(page.getByRole("heading")).toHaveText("Kết nối ổn định");
  await page.route("**/api/v1/readyz", (route) =>
    route.fulfill({ status: 503 }),
  );
  await page.getByRole("button").click();
  await expect(page.getByRole("heading")).toHaveText("Chưa thể kết nối");
  await page.unroute("**/api/v1/readyz");
  await page.getByRole("button").click();
  await expect(page.getByRole("heading")).toHaveText("Kết nối ổn định");
  expect(
    await page.evaluate(() => document.body.scrollWidth <= innerWidth),
  ).toBe(true);
});
test("Design routes fit viewport", async ({ page }) => {
  await page.goto(pathToFileURL("docs/srs/wireframes.html").href);
  for (const link of await page.getByRole("link").all()) {
    await link.click();
    await expect(page.locator("section:visible")).toHaveCount(1);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
});
