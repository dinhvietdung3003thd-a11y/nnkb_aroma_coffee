import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Alert,
  AutoComplete,
  Button,
  Checkbox,
  Empty,
  Input,
  InputNumber,
  Modal,
  Pagination,
  Select,
  Space,
  Spin,
} from "antd";
import { api } from "../services/auth";
function useDebounce(value) {
  const [q, setQ] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQ(value.trim()), 250);
    return () => clearTimeout(timer);
  }, [value]);
  return q;
}
function highlight(label, q) {
  if (!q) return label;
  const pos = label.toLowerCase().indexOf(q.toLowerCase());
  if (pos < 0) return label;
  return (
    <>
      {label.slice(0, pos)}
      <mark>{label.slice(pos, pos + q.length)}</mark>
      {label.slice(pos + q.length)}
    </>
  );
}
export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const q = useDebounce(text);
  useEffect(() => {
    const key = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const results = useQuery({
    queryKey: ["global", q],
    queryFn: () => api("search/global?q=" + encodeURIComponent(q)),
    enabled: open && q.length >= 2,
    retry: false,
  });
  return (
    <>
      <Button onClick={() => setOpen(true)}>Tìm kiếm · Ctrl+K</Button>
      <Modal
        destroyOnHidden
        title="Tìm kiếm nội bộ"
        open={open}
        onCancel={() => setOpen(false)}
        footer={null}
      >
        <Input
          autoFocus
          placeholder="Nhập ít nhất hai ký tự"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {results.error && (
          <Alert type="error" message={results.error.message} />
        )}
        {results.isFetching && <Spin />}
        {q === text.trim() &&
          results.data?.map((r) => (
            <p key={r.type + r.id}>
              {["ingredient", "supplier", "invoice"].includes(r.type) ? (
                <Link
                  onClick={() => setOpen(false)}
                  to={
                    r.type === "invoice"
                      ? "/orders?invoice=" + r.code
                      : "/admin/inventory?tab=" +
                        r.type +
                        "s&q=" +
                        encodeURIComponent(r.code)
                  }
                >
                  {r.code} · {r.label}
                </Link>
              ) : r.type === "report" ? (
                <Link
                  onClick={() => setOpen(false)}
                  to={"/account/reports?report=" + r.id}
                >
                  Báo cáo · {r.label}
                </Link>
              ) : r.type === "customer" ? (
                <Link
                  onClick={() => setOpen(false)}
                  to={"/account/people?customer=" + r.id}
                >
                  Khách hàng · {highlight(r.label, q)}
                </Link>
              ) : r.type === "order" ? (
                <Link onClick={() => setOpen(false)} to={"/orders?id=" + r.id}>
                  Đơn {r.code} · {r.label}
                </Link>
              ) : r.type === "product" ? (
                <Link
                  onClick={() => setOpen(false)}
                  to={"/admin/products?q=" + encodeURIComponent(r.code)}
                >
                  {r.code} · {highlight(r.label, q)}
                </Link>
              ) : (
                <>Nhân viên · {highlight(r.label, q)}</>
              )}
            </p>
          ))}
        {q.length >= 2 && results.data?.length === 0 && (
          <Empty description="Không có kết quả" />
        )}
      </Modal>
    </>
  );
}
export function Search({ natural = false }) {
  const [smart, toggle] = useState(false);
  const [phrase, submit] = useState("");
  const [text, setText] = useState("");
  const q = useDebounce(text);
  const [filters, set] = useState({ sort: "relevance", page: 1 });
  function change(key, value) {
    set((prev) => {
      const next = { ...prev, page: 1 };
      if (value == null) delete next[key];
      else next[key] = value;
      return next;
    });
  }
  const suggestions = useQuery({
    queryKey: ["suggestions", q],
    queryFn: () => api("search/suggestions?q=" + encodeURIComponent(q)),
    enabled: !smart && q.length > 1,
  });
  const categories = useQuery({
    queryKey: ["public-categories"],
    queryFn: () => api("public/categories"),
  });
  const result = useQuery({
    queryKey: ["menuSearch", smart ? phrase : q, filters, smart],
    queryFn: () =>
      smart && phrase
        ? api(
            "search/natural",
            "POST",
            { query: phrase, filters, page: filters.page },
            { full: true },
          )
        : api(
            "public/menu?" +
              new URLSearchParams({ ...filters, q: smart ? "" : q }),
            "GET",
            undefined,
            { full: true },
          ),
    retry: false,
  });
  const meta = result.data?.meta;
  return (
    <div>
      <h1>Thực đơn</h1>
      {natural && (
        <p>
          <Checkbox
            checked={smart}
            onChange={(e) => {
              toggle(e.target.checked);
              submit("");
              setText("");
              change("page", 1);
            }}
          >
            Tìm bằng câu tự nhiên
          </Checkbox>
        </p>
      )}
      <Space wrap>
        {smart ? (
          <Input.Search
            style={{ width: 280 }}
            maxLength={128}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onSearch={(v) => {
              submit(v.trim());
              change("page", 1);
            }}
            enterButton="Tìm"
            placeholder="Trà dưới 50k"
          />
        ) : (
          <AutoComplete
            style={{ width: 260 }}
            value={text}
            options={(text.trim() === q ? (suggestions.data ?? []) : []).map(
              (p) => ({
                value: p.productName,
                label: highlight(p.productName, q),
              }),
            )}
            onChange={(v) => {
              setText(v);
              change("page", 1);
            }}
            placeholder="Tên món hoặc mã"
            allowClear
          />
        )}
        <Select
          allowClear
          placeholder="Danh mục"
          style={{ width: 160 }}
          options={categories.data?.map((x) => ({
            label: x.name,
            value: x.id,
          }))}
          onChange={(v) => change("category", v)}
        />
        <InputNumber
          placeholder="Giá từ"
          min={0}
          precision={0}
          onChange={(v) => change("minPrice", v)}
        />
        <InputNumber
          placeholder="Đến giá"
          min={0}
          precision={0}
          onChange={(v) => change("maxPrice", v)}
        />
        <Select
          value={filters.sort}
          onChange={(v) => change("sort", v)}
          options={[
            { label: "Phù hợp", value: "relevance" },
            { label: "Giá tăng", value: "priceAsc" },
            { label: "Giá giảm", value: "priceDesc" },
            { label: "Mới nhất", value: "newest" },
          ]}
        />
        <Checkbox
          onChange={(e) =>
            change("available", e.target.checked ? "true" : null)
          }
        >
          Còn hàng
        </Checkbox>
      </Space>
      {smart && phrase && (
        <p>Kết quả cho “{phrase}” · AI có thể hiểu sai yêu cầu.</p>
      )}
      {meta?.clarification && <Alert message={meta.clarification} />}
      {meta?.degraded && (
        <Alert type="warning" message="Đang dùng tìm kiếm cơ bản" />
      )}
      {result.error && (
        <Alert
          type="error"
          message={result.error.message}
          action={<Button onClick={() => result.refetch()}>Thử lại</Button>}
        />
      )}
      {result.isFetching || text.trim() !== q ? (
        <Spin />
      ) : (
        <>
          {result.data?.data.length === 0 && (
            <Empty description="Không tìm thấy món" />
          )}
          <div className="menu-list">
            {result.data?.data.map((p) => (
              <article key={p.productId}>
                <div>
                  {p.image && <img src={p.image} alt="" loading="lazy" />}
                  <p>{p.category}</p>
                  <h2>
                    <Link to={"/menu/" + (p.slug ?? p.code.toLowerCase())}>
                      {highlight(p.productName, q)}
                    </Link>
                  </h2>
                  <p>{p.description}</p>
                </div>
                <strong>
                  {p.available
                    ? (p.minPrice === p.maxPrice ? "" : "Từ ") +
                      p.minPrice.toLocaleString("vi-VN") +
                      " ₫"
                    : "Tạm hết"}
                </strong>
              </article>
            ))}
          </div>
          {meta && (
            <Pagination
              current={filters.page}
              total={meta.total}
              showSizeChanger={false}
              onChange={(p) => change("page", p)}
            />
          )}
        </>
      )}
    </div>
  );
}
