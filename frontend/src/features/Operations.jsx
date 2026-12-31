import { useQuery, useMutation } from "@tanstack/react-query";
import { Alert, Button, Popconfirm, Spin } from "antd";
import { api } from "../services/auth";
import "./operations.css";
const labels = {
  READY: "Sẵn sàng",
  OFF: "Đã tắt",
  NO_INDEX: "Chưa có chỉ mục",
  UNAVAILABLE: "Mất kết nối",
  PENDING: "Chờ xử lý",
  QUEUED: "Đã xếp hàng",
  RUNNING: "Đang chạy",
  SENT: "Hoàn tất",
  SUCCEEDED: "Hoàn tất",
  FAILED: "Thất bại",
  CANCELLED: "Đã hủy",
  DLQ: "Cần kiểm tra",
  REINDEX: "Lập chỉ mục",
  FORECAST: "Dự báo",
  OCR: "Đọc hóa đơn",
  EXPORT: "Xuất dữ liệu",
};
const time = (v) =>
  new Date(v).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    dateStyle: "short",
    timeStyle: "short",
  });
function useRead(path, interval = false) {
  return useQuery({
    queryKey: ["operations", path],
    queryFn: () => api(path),
    retry: false,
    refetchInterval: interval,
  });
}
export default function Operations() {
  const policy = useRead("settings"),
    health = useRead("admin/health", 30000),
    jobs = useRead("admin/jobs", 10000);
  const save = useMutation({
    mutationFn: ({ prepay, version }) =>
      api("settings", "PATCH", { version, prepay: !prepay }),
    onSettled: () => policy.refetch(),
  });
  const reindex = useMutation({
    mutationFn: () =>
      api(
        "admin/search/reindex",
        "POST",
        {},
        { headers: { "Idempotency-Key": crypto.randomUUID() } },
      ),
    onSettled: () => jobs.refetch(),
  });
  const reads = [policy, health, jobs];
  if (reads.some((q) => q.isPending)) return <Spin />;
  const error = reads.find((q) => q.error)?.error;
  if (error)
    return (
      <Alert
        type="error"
        message={error.message}
        action={
          <Button onClick={() => reads.forEach((q) => q.refetch())}>
            Thử lại
          </Button>
        }
      />
    );
  const { prepay } = policy.data,
    h = health.data;
  return (
    <div className="operations">
      <div className="ops-row">
        <div>
          <h2>Thời điểm thu tiền</h2>
          <p>
            {prepay
              ? "Có thể thu sau khi xác nhận đơn."
              : "Chỉ thu sau khi đã phục vụ."}
          </p>
        </div>
        <Popconfirm
          title="Đổi chính sách thu tiền của quán?"
          okText="Áp dụng"
          cancelText="Giữ nguyên"
          onConfirm={() => save.mutateAsync(policy.data).catch(() => {})}
        >
          <Button disabled={save.isPending} aria-busy={save.isPending}>
            {prepay ? "Tắt trả trước" : "Cho phép trả trước"}
          </Button>
        </Popconfirm>
      </div>
      {save.error && <Alert type="error" message={save.error.message} />}
      <h2>Tình trạng dịch vụ</h2>
      <dl>
        {[
          ["MySQL", labels[h.database]],
          ["Elasticsearch", labels[h.search]],
          ["Dịch vụ AI nội bộ", labels[h.ai]],
          ["Sao lưu gần nhất", h.backupAt ? time(h.backupAt) : "Chưa ghi nhận"],
          ["Sự kiện chờ xử lý", h.pending],
          ["Sự kiện cần kiểm tra", h.failed],
        ].map(([name, v]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <div className="ops-row">
        <h2>Tác vụ gần đây</h2>
        <Popconfirm
          title="Lập lại chỉ mục từ thực đơn hiện tại?"
          okText="Lập lại"
          cancelText="Hủy"
          onConfirm={() => reindex.mutateAsync().catch(() => {})}
        >
          <Button
            loading={reindex.isPending}
            disabled={h.search === "OFF" || h.search === "UNAVAILABLE"}
          >
            Lập lại chỉ mục
          </Button>
        </Popconfirm>
      </div>
      {reindex.error ? (
        <Alert type="error" message={reindex.error.message} />
      ) : (
        reindex.isSuccess && (
          <p role="status">Đã gửi yêu cầu #{reindex.data.id}.</p>
        )
      )}
      {!jobs.data.length ? (
        <p>Chưa có tác vụ.</p>
      ) : (
        <ul>
          {jobs.data.map((j) => (
            <li key={j.type + j.id}>
              <div>
                {labels[j.type]} #{j.id}
                <small>
                  {time(j.updatedAt)} · {j.attempts} lần chạy
                </small>
              </div>
              <strong>{labels[j.status] ?? j.status}</strong>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
