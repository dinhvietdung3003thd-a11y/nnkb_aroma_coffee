import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Input,
  InputNumber,
  Select,
  Table,
  Skeleton,
  Popconfirm,
  message,
} from "antd";
import { Link, useLocation } from "react-router-dom";
import { currency, useData, useWrite } from "./shared";
import { Editor, field } from "./Inventory";
import { api } from "../../services/auth";
import "./reports.css";
const kinds = {
  revenue: "Doanh thu",
  hourly: "Giờ cao điểm",
  orders: "Đơn hàng",
  refunds: "Hoàn tiền",
  payments: "Dòng tiền",
  methods: "Phương thức",
  products: "Món bán chạy",
  profit: "Lợi nhuận",
  inventory: "Tồn kho",
  suppliers: "Nhà cung cấp",
  shifts: "Ca làm",
  customers: "Khách hàng",
  employees: "Nhân viên",
  promotions: "Khuyến mãi",
};
const names = {
  label: "Nhóm",
  gross: "Trước giảm",
  discount: "Giảm giá",
  refunds: "Hoàn tiền",
  net: "Doanh thu thuần",
  ordersCount: "Đơn đã trả",
  aov: "Trung bình đơn",
  provider: "Phương thức",
  refundDay: "Ngày hoàn",
  incoming: "Thu vào",
  outgoing: "Chi ra",
  unapplied: "Chưa phân bổ",
  units: "Số lượng",
  soldValue: "Đã bán",
  cost: "Giá vốn",
  cogs: "Giá vốn",
  waste: "Hao hụt ngoài giá vốn",
  expense: "Chi phí",
  grossProfit: "Lãi gộp",
  operatingProfit: "Lãi ước tính",
  usesCount: "Lượt dùng",
  receipts: "Phiếu nhập",
  purchaseValue: "Trị giá nhập",
  unit: "Đơn vị",
  opening: "Tồn đầu",
  received: "Nhập",
  issued: "Xuất",
  wasteQty: "Hao hụt",
  closing: "Tồn cuối",
  category: "Loại chi phí",
  amount: "Số tiền",
  occurredAt: "Ngày chi",
  note: "Nội dung",
  status: "Trạng thái",
};
const day = (n) =>
  new Date(Date.now() + 25200000 + 86400000 * n).toISOString().slice(0, 10);
const next = (v) =>
  new Date(Date.parse(v) + 86400000).toISOString().slice(0, 10);
const units = [
  "ordersCount",
  "units",
  "receipts",
  "usesCount",
  "opening",
  "received",
  "issued",
  "wasteQty",
  "closing",
];
const text = [
  "label",
  "provider",
  "refundDay",
  "unit",
  "category",
  "note",
  "status",
];
const label = (v, kind) =>
  kind === "hourly"
    ? v + "h"
    : ({
        PAYOS: "QR payOS",
        CASH: "Tiền mặt",
        MANUAL: "Chuyển khoản",
        PENDING: "Chờ duyệt",
        APPROVED: "Đã duyệt",
      }[v] ?? v);
const time = (v) =>
  new Date(v).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
function Bars({ rows, kind, onPick }) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(Number(r.net))));
  return (
    <div className="bars">
      {rows.map((r) => (
        <button type="button" key={r.label} onClick={() => onPick(r.label)}>
          <span>{label(r.label, kind)}</span>
          <span>
            <i
              style={{
                width: (Math.abs(r.net) * 100) / max + "%",
                background: r.net < 0 ? "var(--clay)" : "var(--leaf)",
              }}
            />
          </span>
          <b>{currency(r.net)}</b>
        </button>
      ))}
    </div>
  );
}
function Overview({ data: d, pick, drill }) {
  return (
    <>
      <div className="kpis">
        {["net", "ordersCount", "aov"].map((key) => (
          <button
            key={key}
            onClick={() => pick(key === "ordersCount" ? "orders" : "revenue")}
          >
            {names[key]}
            <b>
              {key === "ordersCount"
                ? d.summary[key]
                : currency(d.summary[key])}
            </b>
          </button>
        ))}
      </div>
      <div className="book">
        <section>
          <h2>Doanh thu theo ngày</h2>
          {!d.days.length && <p>Chưa thu tiền trong kỳ này.</p>}
          <Bars rows={d.days} onPick={drill} />
          <h2>Tiền theo phương thức</h2>
          <Bars rows={d.methods} onPick={() => pick("methods")} />
          <h2>Giờ cao điểm</h2>
          <Bars rows={d.hours} kind="hourly" onPick={() => pick("hourly")} />
        </section>
        <section>
          <h2>Hoạt động tại quán</h2>
          <div className="tools">
            <Button href="/pos">{d.current.occupied} bàn đang dùng</Button>
            <Button href="/admin/inventory">
              {d.current.low} nguyên liệu sắp hết
            </Button>
            <Button href="/account/people?tab=Quỹ%20tiền%20mặt">
              {d.current.variances} ca lệch chưa duyệt
            </Button>
          </div>
          <h2>Món bán chạy</h2>
          {d.top.length ? (
            d.top.map((r, i) => (
              <button
                className="sale-row"
                key={i}
                onClick={() => pick("products")}
              >
                {r.label}
                <b>{r.units}</b>
              </button>
            ))
          ) : (
            <p>Chưa có món đã hoàn tất.</p>
          )}
          <h2>Nhật ký gần đây</h2>
          {d.recent.map((r, i) => (
            <div className="sale-row" key={i}>
              {r.action}
              <time>{time(r.createdAt)}</time>
            </div>
          ))}
        </section>
      </div>
    </>
  );
}
function Export({ kind, filters }) {
  const [busy, set] = useState(false);
  async function download(format) {
    set(true);
    try {
      const { jobId } = await api(
        "reports/export",
        "POST",
        { kind, filters, format },
        { headers: { "Idempotency-Key": crypto.randomUUID() } },
      );
      for (let i = 0; i < 90; i++) {
        const blob = await api("reports/export/" + jobId, "GET", undefined, {
          blob: true,
        });
        if (blob instanceof Blob) {
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = "aroma-" + kind + "." + format;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 30000);
          return;
        }
        await new Promise((done) => setTimeout(done, 2000));
      }
      throw Error("Tệp chưa sẵn sàng. Vui lòng thử lại sau.");
    } catch (e) {
      message.error(e.message);
    } finally {
      set(false);
    }
  }
  return ["xlsx", "csv"].map((f) => (
    <Button key={f} loading={busy} onClick={() => download(f)}>
      Xuất {f.toUpperCase()}
    </Button>
  ));
}
function Costs({ row, close }) {
  return (
    <Editor
      close={close}
      path={"expenses" + (row.id ? "/" + row.id : "")}
      method={row.id ? "PATCH" : "POST"}
      title="Khoản chi"
      initial={{
        ...row,
        amount: row.amount ? Number(row.amount) : undefined,
        occurredAt: new Date(
          (row.occurredAt ? Date.parse(row.occurredAt) : Date.now()) + 25200000,
        )
          .toISOString()
          .slice(0, 16),
      }}
      convert={(v) => ({
        ...v,
        version: row.version,
        occurredAt: new Date(v.occurredAt + "+07:00").toISOString(),
      })}
    >
      {field("category", "Loại chi phí")}
      {field("amount", "Số tiền", <InputNumber min={1} precision={0} />)}
      {field(
        "occurredAt",
        "Thời điểm chi theo giờ Việt Nam",
        <Input type="datetime-local" />,
      )}
      {field("note", "Nội dung")}
    </Editor>
  );
}
function List({ kind, data, page, turn, filters, user }) {
  const [row, edit] = useState();
  const { send, busy } = useWrite();
  const costs = kind === "expenses";
  const fields = Object.keys(data[0] ?? {}).filter((x) => names[x]);
  const columns = fields.map((k) => ({
    title: names[k],
    dataIndex: k,
    key: k,
    align: text.includes(k) ? "left" : "right",
    render: (v, r) =>
      k === "occurredAt" ? (
        time(v)
      ) : k === "label" && kind === "orders" ? (
        <Link to={"/orders?id=" + r.orderId}>{v}</Link>
      ) : text.includes(k) ? (
        label(v, k === "label" ? kind : "")
      ) : units.includes(k) ? (
        Number(v).toLocaleString("vi-VN", { maximumFractionDigits: 6 })
      ) : (
        currency(v)
      ),
  }));
  if (costs)
    columns.push({
      title: "Thao tác",
      key: "actions",
      render: (_, x) =>
        x.status === "PENDING" && (
          <>
            <Button onClick={() => edit(x)}>Sửa</Button>
            <Popconfirm
              title="Duyệt và khóa khoản chi?"
              onConfirm={() =>
                send("expenses/" + x.id + "/approve", { version: x.version })
              }
            >
              <Button loading={busy}>Duyệt</Button>
            </Popconfirm>
          </>
        ),
    });
  return (
    <>
      <div className="tools">
        {costs ? (
          <Button type="primary" onClick={() => edit({})}>
            Thêm khoản chi
          </Button>
        ) : (
          user.permissions.includes("report.export") && (
            <Export kind={kind} filters={filters} />
          )
        )}
      </div>
      <Table
        dataSource={data.map((x, i) => ({ ...x, key: i }))}
        columns={columns}
        locale={{ emptyText: "Chưa có dữ liệu trong kỳ" }}
        pagination={false}
        scroll={{ x: "max-content" }}
      />
      <div className="tools">
        <Button disabled={page === 1} onClick={() => turn(page - 1)}>
          Trước
        </Button>
        Trang {page}
        <Button disabled={data.length < 30} onClick={() => turn(page + 1)}>
          Sau
        </Button>
      </div>
      {row && <Costs row={row} close={() => edit()} />}
    </>
  );
}
export default function Reports({ user }) {
  const route = useLocation();
  const opts = { dashboard: "Tổng quan", ...kinds, expenses: "Chi phí" };
  const params = new URLSearchParams(route.search);
  const initial = params.get("report");
  const date = (key, fallback) =>
    /^\d{4}-\d{2}-\d{2}$/.test(params.get(key)) &&
    Number.isFinite(Date.parse(params.get(key)))
      ? params.get(key)
      : fallback;
  const [kind, choose] = useState(
      Object.hasOwn(opts, initial) ? initial : "dashboard",
    ),
    [from, start] = useState(date("from", day(-6))),
    [end, until] = useState(date("end", day(0))),
    [area, zone] = useState(),
    [method, channel] = useState(),
    [page, turn] = useState(1);
  const byStore = ["inventory", "suppliers", "expenses", "profit"].includes(
    kind,
  );
  const areas = useData("areas");
  const valid =
    from &&
    end &&
    end >= from &&
    Date.parse(end) - Date.parse(from) < 366 * 86400000;
  const filters = {
    from,
    to: valid ? next(end) : end,
    ...(!byStore && area ? { area } : {}),
    ...(!byStore && method ? { method } : {}),
  };
  const path =
    (["dashboard", "expenses"].includes(kind) ? kind : "reports/" + kind) +
    "?" +
    new URLSearchParams({ ...filters, page });
  const { data, error, refetch, isFetching } = useQuery({
    queryKey: ["counter", path],
    queryFn: () => api(path, "GET", undefined, { full: true }),
    enabled: !!valid,
    staleTime: 15000,
    retry: 1,
  });
  function pick(k) {
    choose(k);
    turn(1);
  }
  const meta = kind === "dashboard" ? data?.data.meta : data?.meta;
  return (
    <div className="counter reports">
      <div className="tools">
        <Select
          aria-label="Báo cáo"
          style={{ width: 190 }}
          options={Object.entries(opts).map(([value, label]) => ({
            value,
            label,
          }))}
          value={kind}
          onChange={pick}
        />
        <label>
          Từ ngày{" "}
          <Input
            type="date"
            value={from}
            onChange={(e) => {
              turn(1);
              start(e.target.value);
            }}
          />
        </label>
        <label>
          Đến hết{" "}
          <Input
            type="date"
            value={end}
            onChange={(e) => {
              turn(1);
              until(e.target.value);
            }}
          />
        </label>
        {!byStore && (
          <>
            <Select
              allowClear
              placeholder="Khu vực"
              aria-label="Khu vực"
              value={area}
              onChange={(v) => {
                turn(1);
                zone(v);
              }}
              options={areas.data?.map((x) => ({ label: x.name, value: x.id }))}
            />
            <Select
              allowClear
              aria-label="Phương thức"
              placeholder="Phương thức"
              value={method}
              onChange={(v) => {
                turn(1);
                channel(v);
              }}
              options={["CASH", "MANUAL", "PAYOS"].map((value) => ({
                value,
                label: label(value),
              }))}
            />
          </>
        )}
        <Button
          loading={isFetching}
          onClick={() => refetch()}
          disabled={!valid}
        >
          Tải lại
        </Button>
      </div>
      {meta?.generatedAt && (
        <time>Giờ Việt Nam · cập nhật {time(meta.generatedAt)}</time>
      )}
      {!valid ? (
        <Alert
          type="warning"
          message="Chọn khoảng ngày hợp lệ tối đa 366 ngày"
        />
      ) : error ? (
        <Alert type="error" message={error.message} />
      ) : !data ? (
        <Skeleton active />
      ) : kind === "dashboard" ? (
        <Overview
          data={data.data}
          pick={pick}
          drill={(d) => {
            start(d);
            until(d);
            pick("orders");
          }}
        />
      ) : (
        <List
          key={kind}
          kind={kind}
          data={data.data}
          filters={filters}
          user={user}
          page={page}
          turn={turn}
        />
      )}
    </div>
  );
}
