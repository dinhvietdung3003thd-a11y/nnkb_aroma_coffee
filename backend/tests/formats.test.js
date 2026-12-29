import { test, expect } from "vitest";
import { encode, decode } from "../src/modules/catalog/formats.js";
import { sanitize } from "../src/modules/catalog/images.js";
import sharp from "sharp";
const sample = {
  productId: "9007199254740999",
  productName: "Cà phê & trà",
  productType: "2",
  quantity: "2.000000",
  unit: "ly",
  price: 35000,
  description: "=1+2",
  createDate: new Date(),
  updateDate: new Date(),
  code: "QA",
  trackingMode: "STOCK",
  status: "ACTIVE",
  version: 1,
};
test.each(["xlsx", "json", "csv", "xml"])("roundtrip %s", async (format) => {
  const buffer = await encode(format, [sample]);
  const [row] = await decode(format, buffer);
  expect(row.ProductID).toBe(sample.productId);
  expect(row.ProductName).toBe(sample.productName);
  expect(row.Description).toBe(sample.description);
  expect(Number(row.Price)).toBe(sample.price);
  if (format === "csv") expect(buffer.toString()).toContain("'=1+2");
});
test("invalid XML and invalid images rejected", async () => {
  await expect(
    decode("xml", Buffer.from("<!DOCTYPE x><Products/>")),
  ).rejects.toMatchObject({ status: 422 });
  await expect(sanitize(Buffer.from("invalid"))).rejects.toMatchObject({
    status: 422,
  });
  const png = await sharp({
    create: { width: 5, height: 6, channels: 3, background: "black" },
  })
    .png()
    .toBuffer();
  expect((await sharp(await sanitize(png)).metadata()).format).toBe("webp");
});
