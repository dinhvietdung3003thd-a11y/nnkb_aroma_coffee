import { Queue, Worker } from "bullmq";
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import {
  query,
  transaction,
  one,
  permissions,
} from "../modules/auth/repository.js";
import { execute, snapshot, createRun } from "../modules/forecast/run.js";
import { today, observe } from "../modules/forecast/data.js";

const connection = {
  host: "redis",
  password: process.env.REDIS_PASSWORD,
  maxRetriesPerRequest: null,
};
const queue = new Queue("aroma-forecast", {
  connection: {
    ...connection,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
  },
});
const worker = new Worker("aroma-forecast", (job) => execute(job.data.id), {
  connection,
  concurrency: 1,
  autorun: false,
});
for (const emitter of [queue, worker])
  emitter.on("error", () => console.error("forecast.queue.offline"));
async function schedule() {
  const date = today();
  if (
    process.env.FORECAST_WEEKLY !== "true" ||
    new Date(date).getUTCDay() !== 1
  )
    return;
  for (const { id: store } of await query(
    "SELECT id FROM stores WHERE status='ACTIVE'",
  )) {
    if (
      await one(
        "SELECT id FROM forecast_runs WHERE store_id=$store AND schedule_key=$date",
        { store, date },
      )
    )
      continue;
    const prior = await one(
      "SELECT j.user_id actor,f.horizon FROM forecast_runs f JOIN ai_jobs j ON f.job_id=j.id JOIN users u ON u.id=j.user_id WHERE f.store_id=$store AND u.status='ACTIVE' AND j.status='SUCCEEDED' ORDER BY f.id DESC LIMIT 1",
      { store },
    );
    if (!prior || !(await permissions(prior.actor)).includes("ai.forecast"))
      continue;
    const data = await snapshot(store, prior.horizon);
    await transaction((t) =>
      createRun(
        t,
        { store, actor: prior.actor, requestId: randomUUID() },
        data,
        date,
      ),
    );
  }
}
let refreshAt = 0;
if (process.env.AI_FORECAST === "true") {
  worker.run().catch(() => process.exit(1));
  for (;;) {
    try {
      if (Date.now() >= refreshAt) {
        await observe();
        await schedule();
        refreshAt = Date.now() + 3600000;
      }
      await query(
        "UPDATE ai_jobs SET status=IF(attempts>=3 OR expires_at<=UTC_TIMESTAMP(),'FAILED','QUEUED'),error_code='TIMEOUT' WHERE type='FORECAST' AND ((status='RUNNING' AND available_at<UTC_TIMESTAMP()) OR (status='QUEUED' AND expires_at<=UTC_TIMESTAMP()))",
      );
      const jobs = await query(
        "SELECT id FROM ai_jobs WHERE type='FORECAST' AND status='QUEUED' AND available_at<=UTC_TIMESTAMP() ORDER BY id LIMIT 20",
      );
      for (const j of jobs)
        await queue.add("forecast", j, {
          jobId: "run-" + j.id,
          priority: 100,
          removeOnComplete: true,
          removeOnFail: true,
        });
    } catch {
      console.error("forecast.dispatch.failed");
    }
    await sleep(3000);
  }
} else {
  await queue.close();
  await worker.close();
  for (;;) await sleep(60000);
}
