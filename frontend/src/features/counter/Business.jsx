import { useState } from "react";
import { Alert, Button, Input } from "antd";
import { Link } from "react-router-dom";
import { api } from "../../services/auth";
import "./business.css";
const number = (v) =>
  Number(v).toLocaleString("vi-VN", { maximumFractionDigits: 6 });
const suggestions = [
  "Doanh thu tuần này",
  "Giờ cao điểm",
  "Margin món",
  "Tồn thấp",
  "Khuyến mãi",
  "Dự báo nhập",
];
function Answer({ reply, user }) {
  if (!reply.source) return <Alert type="info" message={reply.message} />;
  const comparable = new Set(reply.rows.map((r) => r.unit)).size === 1;
  const peak = Math.max(...reply.rows.map((r) => Math.abs(Number(r.value))), 1);
  const canExport = user.permissions.includes("report.export") && reply.filters;
  return (
    <article className="report-answer">
      <small>
        {reply.policy ?? "HIỆN TẠI"} ·{" "}
        {new Date(reply.asOf).toLocaleString("vi-VN", {
          timeZone: "Asia/Ho_Chi_Minh",
        })}{" "}
        UTC+7
      </small>
      <h2>{reply.title}</h2>
      {reply.summary && (
        <strong>
          {number(reply.summary.value)} {reply.summary.unit}
        </strong>
      )}
      <p>{reply.message}</p>
      <dl>
        {reply.rows.map((r, i) => (
          <div key={i}>
            <dt>{r.label}</dt>
            <dd>
              {number(r.value)} {r.unit}
            </dd>
            {comparable && (
              <span
                style={{
                  width: (Math.abs(Number(r.value)) / peak) * 100 + "%",
                  background:
                    Number(r.value) < 0 ? "var(--clay)" : "var(--leaf)",
                }}
              />
            )}
          </div>
        ))}
      </dl>
      <Link to={reply.route}>
        {canExport ? "Mở báo cáo và xuất tệp" : "Xem nguồn"} · {reply.source} →
      </Link>
    </article>
  );
}
export default function Business({ user }) {
  const [q, change] = useState(""),
    [from, start] = useState(""),
    [end, until] = useState(""),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [history, set] = useState([]);
  async function ask(question) {
    if (!question.trim() || busy) return;
    change(question);
    wait(true);
    fail("");
    try {
      const data = await api("ai/business/chat", "POST", {
        question,
        ...(from && end
          ? {
              from,
              to: new Date(Date.parse(end) + 86400000)
                .toISOString()
                .slice(0, 10),
            }
          : {}),
      });
      set((prev) => [{ question, data }, ...prev].slice(0, 8));
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  const invalid = !!from !== !!end || end < from;
  return (
    <div className="business">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(q);
        }}
      >
        <div>
          <Input
            aria-label="Câu hỏi báo cáo"
            maxLength={200}
            value={q}
            onChange={(e) => change(e.target.value)}
            placeholder="Doanh thu hôm qua"
          />
          <Button
            type="primary"
            htmlType="submit"
            loading={busy}
            disabled={!q.trim() || invalid}
          >
            Gửi
          </Button>
        </div>
        <div>
          <label>
            Từ ngày
            <Input
              type="date"
              value={from}
              onChange={(e) => start(e.target.value)}
            />
          </label>
          <label>
            Đến ngày
            <Input
              type="date"
              value={end}
              onChange={(e) => until(e.target.value)}
            />
          </label>
        </div>
      </form>
      <p>
        {invalid
          ? "Chọn đủ hai ngày theo thứ tự."
          : from
            ? "Ưu tiên kỳ bạn chọn, tối đa 90 ngày."
            : "Mặc định 7 ngày gần nhất. AI có thể hiểu sai câu hỏi, hãy đối chiếu nguồn."}
      </p>
      <div className="metrics-ask">
        {suggestions.map((s) => (
          <Button key={s} disabled={invalid || busy} onClick={() => ask(s)}>
            {s}
          </Button>
        ))}
      </div>
      {error && <Alert type="error" message={error} />}
      <div aria-live="polite">
        {history.map(({ question, data }, i) => (
          <div key={i}>
            <h3>{question}</h3>
            <Answer reply={data} user={user} />
          </div>
        ))}
      </div>
    </div>
  );
}
