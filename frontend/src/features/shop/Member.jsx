import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, Form, Input, InputNumber, Spin, Tabs } from "antd";
import { api, useSession } from "../../services/auth";
import { labels, currency } from "../counter/shared";
const display = (v) =>
  new Date(v).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
const iso = (v) => new Date(v + "+07:00").toISOString();
const status = {
  ...labels,
  CONFIRMED: "Đã xác nhận",
  ARRIVED: "Đã đến",
  NO_SHOW: "Không đến",
  EXPIRED: "Hết hạn",
  EARN: "Tích điểm",
  REVERSE: "Hoàn tiền",
  ADJUST: "Điều chỉnh",
};
const required = [{ required: true, message: "Vui lòng nhập thông tin" }];
export function Forms({ booking }) {
  const { user, ready } = useSession();
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [done, complete] = useState(false);
  if (!ready) return <Spin />;
  async function send(v) {
    wait(true);
    fail("");
    try {
      if (booking) {
        const startAt = iso(v.startAt),
          endAt = iso(v.endAt);
        if (Date.parse(startAt) <= Date.now() || endAt <= startAt)
          throw Error("Chọn giờ đến trong tương lai và giờ về sau giờ đến.");
        await api("public/reservations", "POST", { ...v, startAt, endAt });
      } else await api("public/contact", "POST", v);
      complete(true);
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="basket">
      <h1>{booking ? "Đặt bàn" : "Liên hệ"}</h1>
      {done ? (
        <>
          <Alert
            type="success"
            message={
              booking
                ? "Đã gửi yêu cầu đặt bàn. Vui lòng chờ quán xác nhận."
                : "Quán đã nhận lời nhắn của bạn."
            }
          />
          <Link to="/menu">Xem thực đơn</Link>
        </>
      ) : (
        <>
          {error && <Alert type="error" message={error} />}
          <Form layout="vertical" onFinish={send}>
            <Form.Item
              name={booking ? "guestName" : "name"}
              label="Họ tên"
              initialValue={user?.displayName}
              rules={required}
            >
              <Input maxLength={100} />
            </Form.Item>
            {booking ? (
              <>
                <Form.Item
                  name="phone"
                  label="Điện thoại"
                  rules={[
                    ...required,
                    {
                      pattern: /^(0\d{9}|\+[1-9]\d{7,14})$/,
                      message: "Nhập số di động hoặc số quốc tế có dấu +",
                    },
                  ]}
                >
                  <Input type="tel" />
                </Form.Item>
                <Form.Item
                  name="partySize"
                  label="Số khách"
                  initialValue={2}
                  rules={required}
                >
                  <InputNumber min={1} max={999} precision={0} />
                </Form.Item>
                <Form.Item
                  name="startAt"
                  label="Giờ đến (giờ Việt Nam)"
                  rules={required}
                >
                  <Input type="datetime-local" />
                </Form.Item>
                <Form.Item name="endAt" label="Giờ về dự kiến" rules={required}>
                  <Input type="datetime-local" />
                </Form.Item>
              </>
            ) : (
              <>
                <Form.Item
                  name="emailOrPhone"
                  label="Email hoặc điện thoại"
                  initialValue={user?.email}
                  rules={[
                    ...required,
                    {
                      pattern:
                        /^(?:[^\s@]+@[^\s@]+\.[^\s@]+|0\d{9}|\+[1-9]\d{7,14})$/,
                      message: "Kiểm tra lại email hoặc số điện thoại",
                    },
                  ]}
                >
                  <Input maxLength={254} />
                </Form.Item>
                <Form.Item
                  name="body"
                  label="Lời nhắn"
                  rules={[
                    ...required,
                    { min: 5, message: "Nhập ít nhất 5 ký tự" },
                  ]}
                >
                  <Input.TextArea rows={5} maxLength={4000} />
                </Form.Item>
              </>
            )}
            <Button
              htmlType="submit"
              type="primary"
              size="large"
              loading={busy}
              block
            >
              {booking ? "Gửi yêu cầu đặt bàn" : "Gửi lời nhắn"}
            </Button>
          </Form>
        </>
      )}
    </div>
  );
}
export function Member() {
  const { user, ready } = useSession();
  const enabled =
    !!user?.permissions.includes("order.own") &&
    !user.permissions.includes("order.read");
  const { data, error } = useQuery({
    queryKey: ["member", user?.id],
    enabled,
    queryFn: () =>
      Promise.all(
        ["loyalty", "orders", "reservations"].map((path) => api("me/" + path)),
      ),
    retry: false,
    gcTime: 0,
  });
  if (!ready) return <Spin />;
  if (!enabled)
    return (
      <section className="basket">
        <h1>Tài khoản</h1>
        {user ? (
          <Link to="/account/profile">Mở hồ sơ nhân viên</Link>
        ) : (
          <>
            <p>
              Đăng nhập trước khi xác nhận bàn để tích điểm cho đơn của bạn.
            </p>
            <Link to="/account/login">Đăng nhập</Link> ·{" "}
            <Link to="/account/register">Tạo tài khoản</Link>
          </>
        )}
      </section>
    );
  if (error) return <Alert type="error" message={error.message} />;
  if (!data) return <Spin />;
  const [profile, orders, bookings] = data;
  return (
    <div className="basket">
      <h1>{profile.name}</h1>
      <Link to="/account/profile">Quản lý tài khoản</Link>
      <h2>
        {profile.tier} · {profile.points} điểm
      </h2>
      <p>Đã chi {currency(profile.spend)}</p>
      <Tabs
        items={[
          [
            profile.ledger,
            "Sổ điểm",
            (r) => status[r.type] + " · " + r.delta + " điểm",
          ],
          [
            orders,
            "Đơn hàng",
            (r) =>
              r.code + " · " + labels[r.status] + " · " + currency(r.total),
          ],
          [
            bookings,
            "Đặt bàn",
            (r) =>
              "Bàn " +
              r.tableCode +
              " · " +
              r.partySize +
              " khách · " +
              status[r.status],
          ],
        ].map(([rows, label, line]) => ({
          key: label,
          label,
          children: rows.length ? (
            rows.map((r) => (
              <article key={r.id ?? r.code}>
                <div>
                  {line(r)}
                  <p>{display(r.createdAt ?? r.startAt)}</p>
                </div>
              </article>
            ))
          ) : (
            <p>Chưa có giao dịch.</p>
          ),
        }))}
      />
    </div>
  );
}
