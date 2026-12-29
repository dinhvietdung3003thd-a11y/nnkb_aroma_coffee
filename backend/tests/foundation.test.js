import { readFileSync, mkdtempSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { expect, test } from "vitest";

test("development initialization is unique and never overwrites credentials", () => {
  const cwd = mkdtempSync(join(tmpdir(), "aroma-env-"));
  copyFileSync(".env.example", join(cwd, ".env.example"));
  const init = () =>
    spawnSync(process.execPath, [resolve("scripts/env.js")], { cwd });
  expect(init().status).toBe(0);
  const read = () => readFileSync(join(cwd, ".env"), "utf8");
  const original = read();
  const secrets = original
    .split(/\r?\n/)
    .map((line) => line.split("=")[1])
    .filter((value) => /^[a-f0-9]{64}$/.test(value));
  expect(new Set(secrets).size).toBe(7);
  expect(init().status).not.toBe(0);
  expect(read()).toBe(original);
});
test("every backlog task has exactly one tracking row in order", () => {
  const ids = (path) => readFileSync(path, "utf8").match(/^\| P\d\d-\d\d /gm);
  const expected = ids("MASTER_PLAN.md");
  expect(new Set(expected).size).toBe(124);
  expect(ids("PROGRESS.md")).toEqual(expected);
});
