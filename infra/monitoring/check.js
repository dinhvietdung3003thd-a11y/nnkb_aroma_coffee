import { execFileSync } from "node:child_process";
function inspect() {
  const logs = execFileSync(
    "docker",
    [
      "compose",
      "logs",
      "--since",
      "5m",
      "--no-color",
      "--no-log-prefix",
      "backend",
    ],
    {
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  const events = logs.split("\n").flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
  const ops = events.filter((x) => x.event === "ops").at(-1);
  if (!ops) return { alerts: ["missingTelemetry"] };
  const requests = events.filter(
    (x) => x.requestId && Number.isFinite(x.duration),
  );
  const p95 = (values) =>
    values.sort((a, b) => a - b)[Math.ceil(values.length * 0.95) - 1] ?? null;
  const p95ms = p95(requests.map((x) => x.duration));
  const ai = events.filter((x) => Number.isFinite(x.latencyMs));
  const errors =
    requests.filter((x) => x.status >= 500).length /
    Math.max(1, requests.length);
  const alerts = [
    "staleBackup",
    "webhook",
    "unmatched",
    "dlq",
    "drift",
    "waiting",
  ].filter((key) => Number(ops[key]) > 0);
  if (ops.freePercent < 15) alerts.push("disk");
  if (ops.rss > Number(process.env.RSS_LIMIT_BYTES || 1073741824))
    alerts.push("memory");
  if (ops.lagSeconds > 120) alerts.push("outbox");
  if (process.env.EXPECT_KDS === "true" && !ops.kds) alerts.push("kds");
  if (errors > 0.01 || p95ms > 500) alerts.push("http");
  return {
    alerts,
    ops,
    p95ms,
    errors,
    requests: requests.length,
    aiP95: p95(ai.map((x) => x.latencyMs)),
    reportedCost: ai.some((x) => x.cost != null)
      ? ai.reduce((n, x) => n + (x.cost ?? 0), 0)
      : null,
  };
}
let result;
try {
  result = inspect();
} catch {
  result = { alerts: ["monitorUnavailable"] };
}
if (process.argv.includes("--drill")) result.alerts.push("DRILL");
console.log(JSON.stringify(result));
if (result.alerts.length) {
  process.exitCode = 2;
  if (process.env.ALERT_URL) {
    const url = new URL(process.env.ALERT_URL);
    if (url.protocol !== "https:") throw Error("HTTPS required");
    try {
      const response = await fetch(url, {
        method: "POST",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          owner: "operations",
          runbook: "docs/runbook.md",
          alerts: result.alerts,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw Error();
    } catch {
      console.error("Alert delivery failed");
      process.exitCode = 3;
    }
  }
}
