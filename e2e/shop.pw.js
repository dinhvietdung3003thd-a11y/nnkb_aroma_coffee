import { test, expect } from "@playwright/test";
test("P08 public menu, product and basket", async ({ page }) => {
  const fits = async () =>
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  await page.goto("/");
  const menu = page.getByRole("link", { name: "Xem thực đơn" });
  await expect(menu).toBeVisible();
  await fits();
  if (process.env.PW_REVIEW)
    await page.screenshot({
      path: ".local/brew-" + page.viewportSize().width + ".png",
      animations: "disabled",
    });
  await menu.click();
  await page.getByRole("combobox").first().fill("SP001");
  await page.getByRole("link", { name: "Cà phê sữa đá" }).click();
  await expect(
    page.getByRole("heading", { name: "Cà phê sữa đá" }),
  ).toBeVisible();
  await fits();
  await page.getByLabel("Ghi chú cho quầy").fill("Ít đá");
  await page.getByRole("button", { name: "Thêm vào giỏ" }).click();
  await expect(page.getByText(/Tạm tính/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Ít đá/)).toBeVisible();
  await fits();
  await page.getByRole("button", { name: "Bỏ món" }).click();
  await expect(page.getByText(/Giỏ đang trống/)).toBeVisible();
});
