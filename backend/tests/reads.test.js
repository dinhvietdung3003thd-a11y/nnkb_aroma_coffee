import { expect, it, vi } from "vitest";
import { publicReads } from "../src/modules/public/reads.js";

it("shares only the same pending store and query, then reloads", async () => {
  const read = publicReads();
  const load = vi.fn(async () => ({ available: true }));
  const a = read("1", "detail", "SP001", load);
  expect(read("1", "detail", "SP001", load)).toBe(a);
  await Promise.all([
    a,
    read("2", "detail", "SP001", load),
    read("1", "menu", "SP001", load),
    read("1", "detail", "SP002", load),
  ]);
  expect(load).toHaveBeenCalledTimes(4);
  await read("1", "detail", "SP001", load);
  expect(load).toHaveBeenCalledTimes(5);
});
it("does not retain failures", async () => {
  const read = publicReads();
  await expect(
    read("1", "menu", {}, () => {
      throw Error("offline");
    }),
  ).rejects.toThrow("offline");
  await expect(read("1", "menu", {}, async () => 42)).resolves.toBe(42);
});
