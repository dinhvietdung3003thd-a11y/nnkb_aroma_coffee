import { processExport } from "../modules/catalog/export.js";
import { setTimeout } from "node:timers/promises";
for (;;) {
  try {
    await processExport();
  } catch {
    console.error(JSON.stringify({ action: "export.worker.failed" }));
  }
  await setTimeout(2000);
}
