import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, InputNumber, Select, Spin } from "antd";
import { api } from "../../services/auth";
import "./forecast.css";
const num = (n) =>
  n == null
    ? "—"
    : Number(n).toLocaleString("vi-VN", { maximumFractionDigits: 3 });
const path = "ai/forecast/runs";
const models = {
  last: "Kỳ cuối",
  mean7: "Trung bình 7 quan sát",
  weekly: "Cùng thứ tuần trước",
  holtWinters: "Holt–Winters",
  forest: "Random Forest",
};
function Curve({ series }) {
  const points = [...series.actual, ...series.predicted];
  const measured = points
    .filter((p) => p.qty != null)
    .map((p) => Number(p.qty));
  const peak = measured.length ? Math.max(...measured) : null;
  const x = (i) => 16 + (i * 608) / (points.length - 1),
    y = (n) => 171 - (150 * n) / (peak || 1);
  return (
    <>
      <div className="curve-legend">
        <b>Thực tế</b>
        <b>Dự báo · nét đứt</b>
        <span>Đỉnh {num(peak)} phần/ngày</span>
      </div>
      <svg
        viewBox="0 0 640 190"
        role="img"
        aria-label="Số phần theo ngày, thực tế màu xanh và dự báo màu đất nung"
      >
        {[21, 96, 171].map((v) => (
          <path key={v} d={"M16 " + v + "h608"} stroke="var(--line)" />
        ))}
        {points.map((p, i) => {
          if (p.qty == null) return null;
          const future = i >= series.actual.length,
            color = future ? "var(--clay)" : "var(--leaf)";
          return (
            <g key={p.date}>
              {points[i - 1]?.qty != null && (
                <line
                  x1={x(i - 1)}
                  y1={y(points[i - 1].qty)}
                  x2={x(i)}
                  y2={y(p.qty)}
                  stroke={color}
                  strokeWidth="3"
                  strokeDasharray={future ? "6 4" : undefined}
                />
              )}
              <circle cx={x(i)} cy={y(p.qty)} r="4" fill={color}>
                <title>
                  {p.date} · {num(p.qty)}
                </title>
              </circle>
            </g>
          );
        })}
      </svg>
      <div className="curve-legend">
        <span>{points[0].date}</span>
        <span>{points.at(-1).date}</span>
      </div>
      <details>
        <summary>Số liệu từng ngày</summary>
        {points.map((p, i) => (
          <div className="curve-legend" key={p.date}>
            <span>{p.date}</span>
            <span>
              {i >= series.actual.length
                ? "Dự báo"
                : p.stockout
                  ? "Hết hàng"
                  : p.qty == null
                    ? "Thiếu dữ liệu"
                    : "Đã bán"}
            </span>
            <b>{num(p.qty)}</b>
          </div>
        ))}
      </details>
    </>
  );
}
function Planning({ run }) {
  const [days, setDays] = useState(run.horizon),
    [safety, setSafety] = useState(0),
    [selected, pick] = useState(),
    [pack, size] = useState(1);
  const [showAll, expand] = useState(false);
  const args = {
    runId: run.id,
    leadDays: days || run.horizon,
    safetyPct: safety ?? 0,
    ...(selected ? { ingredientId: selected, pack: pack || 1 } : {}),
  };
  const { data, error } = useQuery({
    queryKey: ["plan", args],
    queryFn: () =>
      api("ai/forecast/recommendations?" + new URLSearchParams(args)),
    retry: false,
  });
  return (
    <div className="needs">
      <h2>Nguyên liệu cần thêm</h2>
      <p>
        Trừ tồn khả dụng và phần hàng chưa nhận có lịch giao từ bây giờ đến cuối
        kỳ. Đơn quá hạn hoặc chưa hẹn giao cần kiểm tra riêng. Hệ thống không tự
        tạo đơn.
      </p>
      <div className="forecast-row">
        <label>
          Ngày chờ hàng
          <InputNumber
            value={days}
            min={1}
            precision={0}
            max={run.horizon}
            onChange={setDays}
          />
        </label>
        <label>
          Dự phòng (%)
          <InputNumber value={safety} min={0} max={100} onChange={setSafety} />
        </label>
        <label>
          Nguyên liệu
          <Select
            allowClear
            placeholder="Chọn để đổi quy cách"
            value={selected}
            onChange={(v) => {
              pick(v);
              size(1);
            }}
            options={data?.rows.map((r) => ({
              value: r.id,
              label: r.name + " · " + r.unit,
            }))}
          />
        </label>
        <label>
          Đơn vị mỗi gói
          <InputNumber
            value={pack}
            min={0.001}
            disabled={!selected}
            onChange={size}
          />
        </label>
      </div>
      {error && <Alert type="error" message={error.message} />}
      {data?.warning && <Alert type="warning" message={data.warning} />}
      {!data?.rows.length && data && (
        <p>Chưa đủ dữ liệu để tính nhu cầu nguyên liệu.</p>
      )}
      {data?.rows.some((r) => Number(r.suggested) === 0) && (
        <Button aria-expanded={showAll} onClick={() => expand(!showAll)}>
          {showAll
            ? "Chỉ xem nguyên liệu cần thêm"
            : "Xem cả nguyên liệu đã đủ"}
        </Button>
      )}
      {data?.rows
        .filter((r) => showAll || Number(r.suggested) > 0 || r.id === selected)
        .map((r) => (
          <article key={r.id}>
            <div className="curve-legend">
              <b>{r.name}</b>
              <strong>
                {num(r.suggested)} {r.unit}
              </strong>
            </div>
            <p>
              Cần {num(r.demand)} · Dự phòng {num(r.safety)} · Có{" "}
              {num(r.available)} · Đang về {num(r.inbound)} {r.unit}
            </p>
          </article>
        ))}
    </div>
  );
}
function Result({ run, user }) {
  const [id, pick] = useState();
  const series =
    run.series.find((s) => s.variantId === id) ??
    run.series
      .filter((s) => s.predicted.length)
      .sort(
        (a, b) =>
          run.metrics[b.variantId].observations -
          run.metrics[a.variantId].observations,
      )[0] ??
    run.series[0];
  if (!series) return <Alert message="Chưa có biến thể trong kỳ." />;
  const metric = run.metrics[series.variantId];
  return (
    <>
      <div className="projection">
        <small>
          {run.development && "Dữ liệu phát triển · "}
          {run.modelVersion} · Chốt {run.asOf} · {run.horizon} ngày
        </small>
        <Select
          aria-label="Biến thể"
          showSearch
          optionFilterProp="label"
          value={series.variantId}
          onChange={pick}
          options={run.series.map((s) => ({
            value: s.variantId,
            label: s.label,
          }))}
        />
        <h2>
          {series.predicted.length
            ? models[metric.selected]
            : "Chưa có dữ liệu bán"}
        </h2>
        <p>
          {metric.observations} ngày có dữ liệu. Ngày thiếu hoặc hết hàng được
          để trống.
        </p>
        {metric.warnings.includes("INSUFFICIENT_HISTORY") && (
          <Alert
            type="warning"
            message="Lịch sử ngắn. Chưa đủ dữ liệu để đánh giá mùa vụ."
          />
        )}
        <Curve series={series} />
        <details>
          <summary>So sánh sai số kiểm thử</summary>
          {Object.entries(metric.comparison).map(([key, m]) => (
            <p key={key}>
              {models[key]} ·{" "}
              {m.scores
                ? "MAE " +
                  num(m.scores.mae) +
                  " · RMSE " +
                  num(m.scores.rmse) +
                  " · WAPE " +
                  (m.scores.wape == null ? "—" : num(100 * m.scores.wape) + "%")
                : "Chưa đủ quan sát"}
            </p>
          ))}
        </details>
      </div>
      {user.permissions.includes("stock.read") && <Planning run={run} />}
    </>
  );
}
export default function Forecast({ user }) {
  const [id, pick] = useState(() =>
      new URLSearchParams(location.search).get("run"),
    ),
    [horizon, set] = useState(7),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const list = useQuery({
    queryKey: ["forecast-runs"],
    queryFn: () => api(path),
  });
  const selected = id ?? list.data?.[0]?.id;
  const run = useQuery({
    queryKey: ["run", selected],
    queryFn: () => api(path + "/" + selected),
    enabled: !!selected,
    refetchInterval: (q) =>
      ["QUEUED", "RUNNING"].includes(q.state.data?.status) ? 2000 : false,
  });
  async function create() {
    wait(true);
    fail("");
    try {
      const r = await api(
        path,
        "POST",
        { horizon },
        { headers: { "Idempotency-Key": crypto.randomUUID() } },
      );
      pick(r.id);
      await list.refetch();
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  const pending = ["QUEUED", "RUNNING"].includes(run.data?.status);
  return (
    <div className="forecast">
      <p>
        AI ước tính nhu cầu theo lượng đã phục vụ. Hãy kiểm tra lịch bán và tồn
        kho trước khi quyết định.
      </p>
      <div className="forecast-row">
        <label>
          Lịch sử
          <Select
            value={selected}
            onChange={pick}
            placeholder="Chưa có lần chạy"
            options={list.data?.map((r) => ({
              value: r.id,
              label: "#" + r.id + " · " + r.asOf + " · " + r.horizon + " ngày",
            }))}
          />
        </label>
        <label>
          Kỳ dự báo
          <Select
            value={horizon}
            onChange={set}
            options={[7, 14].map((v) => ({ value: v, label: v + " ngày" }))}
          />
        </label>
        <Button type="primary" loading={busy || pending} onClick={create}>
          Chạy dự báo
        </Button>
      </div>
      {(error || list.error || run.error) && (
        <Alert
          type="error"
          message={error || list.error?.message || run.error?.message}
        />
      )}
      {run.isLoading && <Spin />}
      {pending && <p role="status">Đang xử lý · {run.data.progress}%</p>}
      {["FAILED", "CANCELLED"].includes(run.data?.status) && (
        <Alert
          type="error"
          message="Chưa tạo được dự báo. Kiểm tra dịch vụ và quyền truy cập."
        />
      )}
      {run.data?.status === "SUCCEEDED" && (
        <Result user={user} key={selected} run={run.data} />
      )}
    </div>
  );
}
