import { api, useSession } from "../../services/auth";
import { useState, useEffect } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Form, Input, QRCode, Spin } from "antd";
import { labels, currency } from "../counter/shared";
export const readTable = () =>
  JSON.parse(sessionStorage.getItem("aroma.table") || "null");
const saveTable = (data) =>
  sessionStorage.setItem("aroma.table", JSON.stringify(data));
async function guestApi(path, data, retry) {
  const response = await fetch("/api/v1/public/" + path, {
    method: data ? "POST" : "GET",
    credentials: "omit",
    headers: {
      "Content-Type": "application/json",
      ...(path.startsWith("orders")
        ? { Authorization: "Bearer " + readTable()?.token }
        : {}),
      ...(retry ? { "Idempotency-Key": retry } : {}),
    },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(12000),
  });
  const body = await response.json();
  if (!response.ok) {
    if (response.status === 401 && path.startsWith("orders")) saveTable(null);
    throw Error(body.error?.message || "Chưa kết nối được với quầy");
  }
  return body.data;
}
function useAction() {
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function run(fn) {
    if (busy) return;
    wait(true);
    fail("");
    try {
      await fn();
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return {
    run,
    busy,
    warning: error && <Alert type="error" message={error} />,
  };
}
export function Verify() {
  const { ready } = useSession();
  const { table } = useParams(),
    nav = useNavigate();
  const { run, busy, warning } = useAction();
  return (
    <div className="basket">
      <h1>Xác nhận bàn</h1>
      <p>Nhập 8 số nhân viên cung cấp tại bàn.</p>
      {warning}
      <Form
        layout="vertical"
        onFinish={({ pin }) =>
          run(async () => {
            const result = await api("public/table-sessions/verify", "POST", {
              table,
              pin,
            });
            saveTable({ ...result, orders: [] });
            nav("/menu", { replace: true });
          })
        }
      >
        <Form.Item
          name="pin"
          label="Mã tại bàn"
          rules={[
            { required: true, pattern: /^\d{8}$/, message: "Nhập đủ 8 số" },
          ]}
        >
          <Input
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={8}
            size="large"
          />
        </Form.Item>
        <Button
          type="primary"
          htmlType="submit"
          disabled={!ready}
          size="large"
          loading={busy}
        >
          Xác nhận bàn
        </Button>
      </Form>
    </div>
  );
}
export function Submit({ cart, total, update }) {
  const table = readTable(),
    nav = useNavigate();
  const { run, busy, warning } = useAction();
  if (!table || Date.parse(table.expiresAt) <= Date.now())
    return <p>Quét mã QR tại bàn để gửi đơn.</p>;
  return (
    <div>
      {warning}
      <Button
        size="large"
        type="primary"
        block
        loading={busy}
        onClick={() =>
          run(async () => {
            const data = {
              items: cart.map((x) => x.item),
              expectedTotal: total,
            };
            const key = JSON.stringify(data);
            const retry =
              table.pending?.key === key
                ? table.pending.retry
                : crypto.randomUUID();
            saveTable({ ...table, pending: { key, retry } });
            const result = await guestApi("orders", data, retry);
            const orders = [
              result.token,
              ...table.orders.filter((t) => t !== result.token),
            ];
            saveTable({ ...table, orders, pending: null });
            update([]);
            nav("/track");
          })
        }
      >
        Gửi đơn tại bàn {table.table}
      </Button>
    </div>
  );
}
function Pay({ order, path, payment, refresh }) {
  const { busy, warning, run } = useAction();
  const [now, tick] = useState(Date.now);
  const a = payment?.attempt;
  useEffect(() => {
    if (!a?.expiresAt) return;
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [a?.expiresAt]);
  const live =
    a &&
    ["CREATING", "PENDING", "PARTIAL", "RECONCILIATION_REQUIRED"].includes(
      a.status,
    );
  if (order.paymentStatus === "PAID")
    return <Alert type="success" message="Đã xác minh thanh toán" />;
  if (live)
    return (
      <div>
        <h2>Chờ xác minh thanh toán</h2>
        {a.qrPayload && Date.parse(a.expiresAt) > now ? (
          <>
            <p>
              {currency(a.amountVnd)} · {a.description}
            </p>
            <QRCode size={196} value={a.qrPayload} />
            <p>Còn {Math.ceil((Date.parse(a.expiresAt) - now) / 1000)} giây</p>
            {a.checkoutUrl && (
              <a href={a.checkoutUrl} rel="noreferrer" target="_blank">
                Mở trang thanh toán payOS
              </a>
            )}
          </>
        ) : (
          <p>Đang đối soát. Vui lòng không chuyển khoản lần nữa.</p>
        )}
      </div>
    );
  if (!order.canPay) return null;
  return (
    <div>
      {warning}
      <p>Bạn có thể trả tiền mặt tại quầy hoặc dùng mã QR.</p>
      <Button
        loading={busy}
        onClick={() =>
          run(async () => {
            const data = { version: order.version, expectedTotal: order.total };
            const table = readTable(),
              key = path + "-" + order.version;
            const retry =
              table.payment?.key === key
                ? table.payment.retry
                : crypto.randomUUID();
            saveTable({ ...table, payment: { key, retry } });
            await guestApi(path + "/checkout", data, retry);
            await refresh();
          })
        }
      >
        Thanh toán QR
      </Button>
    </div>
  );
}
export function Track() {
  const table = readTable(),
    [index, choose] = useState(0),
    token = table?.orders[index];
  const path = "orders/" + token;
  const { data, error, refetch } = useQuery({
    queryKey: ["guest", token],
    enabled: !!token,
    retry: false,
    refetchInterval: 4000,
    queryFn: async () => ({
      order: await guestApi(path),
      payment: await guestApi(path + "/payment"),
    }),
  });
  if (!token)
    return (
      <p>
        Chưa có đơn trong phiên. <Link to="/menu">Xem thực đơn</Link>
      </p>
    );
  if (error)
    return (
      <Alert
        type="warning"
        message={error.message}
        action={<Button onClick={() => refetch()}>Thử lại</Button>}
      />
    );
  if (!data) return <Spin />;
  const { order: o, payment } = data;
  return (
    <section className="basket">
      <h1>Bàn {table.table}</h1>
      {table.orders.length > 1 &&
        table.orders.map((key, i) => (
          <Button
            key={key}
            type={index === i ? "primary" : "default"}
            onClick={() => choose(i)}
          >
            Đơn {table.orders.length - i}
          </Button>
        ))}
      <p>{o.code}</p>
      <h2 aria-live="polite">{labels[o.status] ?? o.status}</h2>
      {o.items.map((x, i) => (
        <article key={i}>
          <div>
            {x.name} · {x.label} × {x.qty}
            <p>
              {labels[x.status]}{" "}
              {x.toppings.map((t) => t.name + " × " + t.qty).join(", ")}
            </p>
          </div>
          <strong>
            {x.status !== "CANCELLED" && currency(x.qty * x.unitPrice)}
          </strong>
        </article>
      ))}
      {o.discount > 0 && <p>Đã giảm {currency(o.discount)}</p>}
      <h2>Tổng {currency(o.total)}</h2>
      <Pay
        key={token}
        order={o}
        path={path}
        payment={payment}
        refresh={refetch}
      />
      {o.receipts.map((r) => (
        <details key={r.code}>
          <summary>Hóa đơn {r.code}</summary>
          <p>
            {r.shop} · {new Date(r.issuedAt).toLocaleString("vi-VN")}
          </p>
          {r.lines.map((l, i) => (
            <div key={i}>
              {l.name} {l.qty && "× " + l.qty} · {currency(l.amount)}
            </div>
          ))}
          <strong>{currency(r.total)}</strong>
        </details>
      ))}
      <p>
        <Link to="/menu">Gọi thêm món</Link>
      </p>
    </section>
  );
}
