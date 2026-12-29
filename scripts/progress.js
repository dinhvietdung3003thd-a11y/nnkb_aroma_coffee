import { readFileSync, writeFileSync } from "node:fs";
const [id, state, result] = process.argv.slice(2);
const lines = readFileSync("PROGRESS.md", "utf8").split("\n");
const index = lines.findIndex((row) => row.startsWith("| " + id + " |"));
if (
  index < 0 ||
  !result ||
  result.includes("|") ||
  !["READY", "IN_PROGRESS", "REVIEW", "QA", "DONE", "BLOCKED"].includes(state)
)
  throw Error("Invalid progress entry");
const row = lines[index].split("|");
row.splice(-3, 2, " " + state + " ", " " + result + " ");
lines[index] = row.join("|");
writeFileSync("PROGRESS.md", lines.join("\n"));
