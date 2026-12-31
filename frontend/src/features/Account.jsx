const Operations = lazy(() => import("./Operations"));
const Forecast = lazy(() => import("./counter/Forecast"));
const Business = lazy(() => import("./counter/Business"));
import { Inbox } from "./Inbox";
import { GlobalSearch } from "./Search";
import { lazy, Suspense } from "react";
const Invoices = lazy(() => import("./counter/Invoices"));
const Reports = lazy(() => import("./counter/Reports"));
const People = lazy(() => import("./counter/People"));
const Inventory = lazy(() => import("./counter/Inventory"));
const Counter = lazy(() => import("./counter/Counter"));
const Products = lazy(() => import("./Products"));
import { useState } from "react";
import { Form, Input, Button, Alert, Popconfirm, Spin } from "antd";
import {
  Link,
  NavLink,
  Navigate,
  useNavigate,
  useLocation,
} from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  api,
  clearSession,
  useSession,
  login,
  loadUser,
} from "../services/auth";
import Admin from "./Admin";
import "./account.css";
const pages = {
  pos: ["Bán hàng"],
  orders: ["Đơn hàng"],
  forecast: ["Dự báo"],
  business: ["Hỏi báo cáo"],
  ocr: ["Đọc hóa đơn"],
  reports: ["Báo cáo"],
  people: ["Thành viên và ca làm"],
  inventory: ["Kho và mua hàng"],
  kds: ["Pha chế"],
  login: ["Đăng nhập", "email", "password"],
  register: ["Tạo tài khoản", "displayName", "email", "password"],
  forgot: ["Quên mật khẩu", "email"],
  reset: ["Đặt lại mật khẩu", "password"],
  profile: ["Hồ sơ", "displayName"],
  change: ["Đổi mật khẩu", "currentPassword", "password"],
  sessions: ["Thiết bị đăng nhập"],
  products: ["Sản phẩm"],
  users: ["Nhân viên và tài khoản"],
  roles: ["Vai trò và quyền"],
  audit: ["Nhật ký"],
  operations: ["Vận hành cửa hàng"],
};
const labels = {
  displayName: "Tên hiển thị",
  email: "Email",
  password: "Mật khẩu",
  currentPassword: "Mật khẩu hiện tại",
};
export function Credentials({ fields }) {
  return fields.map((key) => {
    const secret = key.toLowerCase().includes("password");
    return (
      <Form.Item
        key={key}
        name={key}
        label={labels[key]}
        rules={[
          {
            required: true,
            whitespace: true,
            message: "Vui lòng nhập " + labels[key].toLowerCase(),
          },
          ...(secret
            ? [{ min: 12, message: "Cần ít nhất 12 ký tự" }]
            : key === "email"
              ? [{ type: "email", message: "Email không hợp lệ" }]
              : [{ max: 100 }]),
        ]}
      >
        {secret ? (
          <Input.Password
            autoComplete={
              key === "currentPassword" ||
              (fields.length === 2 && fields.includes("email"))
                ? "current-password"
                : "new-password"
            }
          />
        ) : (
          <Input autoComplete={key === "email" ? "email" : "name"} />
        )}
      </Form.Item>
    );
  });
}
function Sessions({ exit, fail }) {
  const q = useQuery({
    queryKey: ["sessions"],
    queryFn: () => api("auth/sessions"),
    retry: false,
  });
  if (q.isPending) return <Spin />;
  if (q.error) return <Button onClick={() => q.refetch()}>Tải lại</Button>;
  return q.data.map((s) => (
    <article key={s.id}>
      <b>{Number(s.current) ? "Thiết bị này" : "Phiên khác"}</b>
      <p>{s.device}</p>
      <time>{new Date(s.createdAt).toLocaleString("vi-VN")}</time>
      <Popconfirm
        title="Thu hồi phiên này?"
        onConfirm={async () => {
          try {
            await api("auth/sessions/" + s.id, "DELETE");
            if (Number(s.current)) exit();
            else q.refetch();
          } catch (e) {
            fail(e.message);
          }
        }}
      >
        <Button danger>Thu hồi</Button>
      </Popconfirm>
    </article>
  ));
}
export function Account() {
  const { user, ready } = useSession();
  const page = useLocation().pathname.split("/").at(-1);
  const navigate = useNavigate();
  const client = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const [notice, info] = useState("");
  const [resetToken] = useState(() => location.hash.slice(1));
  const flags = useQuery({
    queryKey: ["features"],
    queryFn: () => api("ai/features"),
    enabled: !!user,
    retry: false,
  });
  if (
    !ready ||
    (user && ["ocr", "business", "forecast"].includes(page) && flags.isLoading)
  )
    return <Spin fullscreen />;
  const visible = user
    ? [
        "profile",
        ...(flags.data?.business &&
        user.permissions.includes("ai.business") &&
        user.permissions.includes("report.read")
          ? ["business"]
          : []),
        ...(flags.data?.forecast && user.permissions.includes("ai.forecast")
          ? ["forecast"]
          : []),
        ...(flags.data?.ocr && user.permissions.includes("ai.ocr")
          ? ["ocr"]
          : []),
        ...(user.permissions.includes("report.read") ? ["reports"] : []),
        ...(user.permissions.some((x) =>
          [
            "order.read",
            "kitchen.read",
            "customer.read",
            "employee.manage",
            "shift.open",
          ].includes(x),
        )
          ? ["people"]
          : []),
        "sessions",
        "change",
        ...(user.permissions.includes("stock.read") ? ["inventory"] : []),
        ...(user.permissions.includes("order.read") ? ["pos", "orders"] : []),
        ...(user.permissions.includes("kitchen.read") ? ["kds"] : []),
        ...(user.permissions.includes("product.read") ? ["products"] : []),
        ...(user.permissions.includes("role.manage") ? ["users", "roles"] : []),
        ...(user.permissions.includes("settings.manage") ? ["operations"] : []),
        ...(user.permissions.includes("audit.read") ? ["audit"] : []),
      ]
    : ["login", "register", "forgot", "reset"];
  if (!visible.includes(page))
    return (
      <Navigate replace to={user ? "/account/profile" : "/account/login"} />
    );
  const [title, ...fields] = pages[page];
  function exit() {
    clearSession();
    client.clear();
    navigate("/account/login", { replace: true });
  }
  async function submit(data) {
    fail("");
    info("");
    setBusy(true);
    try {
      switch (page) {
        case "login":
          await login(data);
          navigate("/account/profile");
          break;
        case "profile":
          await api("auth/me", "PATCH", { ...data, version: user.version });
          await loadUser();
          info("Đã lưu hồ sơ");
          break;
        case "change":
          await api("auth/change-password", "POST", data);
          exit();
          break;
        case "reset":
          await api("auth/reset-password", "POST", {
            ...data,
            token: resetToken,
          });
          exit();
          break;
        default:
          info(
            (
              await api(
                page === "forgot" ? "auth/forgot-password" : "auth/register",
                "POST",
                data,
              )
            ).message,
          );
      }
    } catch (e) {
      fail(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={"account " + (user ? "staff" : "guest")}>
      <aside>
        <Link className="wordmark" to="/">
          Aroma Coffee
        </Link>
        {user ? (
          <>
            <p>{user.displayName}</p>
            {user.permissions.includes("notification.read") && (
              <Inbox user={user} />
            )}
            {user.permissions.includes("search.global") && <GlobalSearch />}
            <nav>
              {user.permissions.includes("order.own") &&
                !user.permissions.includes("order.read") && (
                  <NavLink to="/member">Điểm và đơn hàng</NavLink>
                )}
              {visible.map((k) => (
                <NavLink
                  key={k}
                  to={
                    ["pos", "orders", "kds"].includes(k)
                      ? "/" + k
                      : k === "inventory"
                        ? "/admin/inventory"
                        : k === "products"
                          ? "/admin/products"
                          : "/account/" + k
                  }
                >
                  {pages[k][0]}
                </NavLink>
              ))}
            </nav>
            <Button
              onClick={async () => {
                try {
                  await api("auth/logout", "POST", {});
                  exit();
                } catch (e) {
                  fail(e.message);
                }
              }}
            >
              Đăng xuất
            </Button>
          </>
        ) : (
          <div className="brand-art">
            <svg viewBox="0 0 320 260" aria-hidden="true">
              <g fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="160" cy="132" r="115" />
                <circle cx="160" cy="132" r="108" />
                <path d="M76 120H220Q215 200 148 200T76 120M220 128C281 109 249 179 203 174M60 205H243M142 105C175 75 102 83 148 44M170 105C198 82 143 82 179 62M115 105C133 82 86 82 117 62" />
              </g>
            </svg>
            <h2>
              Chào ngày mới
              <br />
              cùng Aroma.
            </h2>
          </div>
        )}
      </aside>
      <div className="pane">
        <section>
          <small>
            {["pos", "orders", "kds"].includes(page)
              ? "AROMA / VẬN HÀNH"
              : page === "products"
                ? "QUẢN TRỊ / THỰC ĐƠN"
                : user
                  ? page === "forecast"
                    ? "KHO / NHU CẦU"
                    : page === "business"
                      ? "BÁO CÁO / PHÂN TÍCH"
                      : page === "ocr"
                        ? "KHO / ĐỐI CHIẾU"
                        : "QUẢN LÝ TÀI KHOẢN"
                  : "AROMA • THÀNH VIÊN"}
          </small>
          <h1>{title}</h1>
          {error && <Alert type="error" role="alert" message={error} />}
          {notice && <Alert type="success" message={notice} />}
          {fields.length > 0 && (
            <Form
              key={page}
              layout="vertical"
              size="large"
              initialValues={{ displayName: user?.displayName }}
              onFinish={submit}
            >
              <Credentials fields={fields} />
              <Button block loading={busy} htmlType="submit" type="primary">
                {page === "profile" ? "Lưu thay đổi" : title}
              </Button>
            </Form>
          )}
          {!user && (
            <nav>
              {visible
                .filter((k) => k !== page && k !== "reset")
                .map((k) => (
                  <Link key={k} to={"/account/" + k}>
                    {pages[k][0]}
                  </Link>
                ))}
            </nav>
          )}
          {["pos", "orders", "kds"].includes(page) && (
            <Suspense fallback={<Spin />}>
              <Counter key={location.search} page={page} user={user} />
            </Suspense>
          )}
          {page === "operations" && (
            <Suspense fallback={<Spin />}>
              <Operations />
            </Suspense>
          )}
          {page === "forecast" && (
            <Suspense fallback={<Spin />}>
              <Forecast user={user} />
            </Suspense>
          )}
          {page === "business" && (
            <Suspense fallback={<Spin />}>
              <Business user={user} />
            </Suspense>
          )}
          {page === "ocr" && (
            <Suspense fallback={<Spin />}>
              <Invoices user={user} />
            </Suspense>
          )}
          {page === "reports" && (
            <Suspense fallback={<Spin />}>
              <Reports key={location.search} user={user} />
            </Suspense>
          )}
          {page === "people" && (
            <Suspense fallback={<Spin />}>
              <People user={user} />
            </Suspense>
          )}
          {page === "inventory" && (
            <Suspense fallback={<Spin />}>
              <Inventory user={user} />
            </Suspense>
          )}
          {page === "products" && (
            <Suspense fallback={<Spin />}>
              <Products key={location.search} />
            </Suspense>
          )}
          {page === "sessions" && <Sessions exit={exit} fail={fail} />}
          {["users", "roles", "audit"].includes(page) && (
            <Admin key={page} page={page} />
          )}
        </section>
      </div>
    </div>
  );
}
