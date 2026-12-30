import { lazy, Suspense } from "react";
import Shop from "./features/shop/Shop";
import {
  BrowserRouter,
  Routes,
  Route,
  Link,
  useLocation,
} from "react-router-dom";
const Account = lazy(() =>
  import("./features/Account").then((m) => ({ default: m.Account })),
);
import { start } from "./services/auth";
start().catch(() => {});
function Screen() {
  const location = useLocation();
  return (
    <Routes>
      {["pos", "orders", "kds"].map((p) => (
        <Route key={p} path={"/" + p} element={<Account key={p} />} />
      ))}

      <Route path="/admin/inventory" element={<Account key="inventory" />} />
      <Route path="/admin/products" element={<Account key="catalog" />} />
      <Route path="/account/*" element={<Account key={location.pathname} />} />
      <Route path="/status" element={<Status />} />
      <Route
        path="/*"
        element={
          <Suspense fallback="Đang tải…">
            <Shop />
          </Suspense>
        }
      />
    </Routes>
  );
}
import { createRoot } from "react-dom/client";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { Button, ConfigProvider } from "antd";
import "./assets/tokens.css";
import "./app/style.css";
const client = new QueryClient();
async function probe() {
  const response = await fetch("/api/v1/readyz", {
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok || (await response.json()).data.status !== "ready")
    throw Error("Unavailable");
  return new Date().toLocaleTimeString("vi-VN");
}
function Status() {
  const { isFetching, isError, data, refetch } = useQuery({
    queryKey: ["ready"],
    queryFn: probe,
    retry: false,
    refetchInterval: 30000,
    networkMode: "always",
  });
  return (
    <main>
      <header>
        <svg
          width="38"
          height="38"
          viewBox="0 0 40 40"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          aria-hidden="true"
        >
          <path d="M4 14h24v6a12 12 0 0 1-24 0ZM28 14h3a6 6 0 0 1 0 12h-4M3 36h29M13 10q4-3 0-8m7 8q4-3 0-8" />
        </svg>
        Aroma Coffee
      </header>
      <section aria-live="polite">
        <small>HỆ THỐNG NỘI BỘ</small>
        <h1>
          {isFetching
            ? "Đang kiểm tra…"
            : isError
              ? "Chưa thể kết nối"
              : "Kết nối ổn định"}
        </h1>
        <p>
          {isError
            ? "Kiểm tra mạng hoặc thử lại sau."
            : data
              ? "API và cơ sở dữ liệu phản hồi lúc " + data + "."
              : "Đang chờ phản hồi từ máy chủ."}
        </p>
        <Button
          type="primary"
          size="large"
          loading={isFetching}
          onClick={() => refetch()}
        >
          Kiểm tra lại
        </Button>
      </section>
      <footer>
        Aroma Coffee / Môi trường phát triển · <Link to="/menu">Tìm món</Link> ·{" "}
        <Link to="/account/login">Tài khoản</Link>
      </footer>
    </main>
  );
}
createRoot(document.getElementById("root")).render(
  <QueryClientProvider client={client}>
    <ConfigProvider
      theme={{
        token: {
          colorPrimary: "#245849",
          borderRadius: 12,
          controlHeightLG: 48,
        },
      }}
    >
      <BrowserRouter>
        <Suspense fallback="Đang tải…">
          <Screen />
        </Suspense>
      </BrowserRouter>
    </ConfigProvider>
  </QueryClientProvider>,
);
