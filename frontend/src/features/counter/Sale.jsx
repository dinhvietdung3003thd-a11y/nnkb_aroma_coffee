import { useState } from "react";
import {
  Button,
  Input,
  InputNumber,
  Radio,
  Modal,
  Select,
  Form,
  Pagination,
  Alert,
  Spin,
  Popconfirm,
} from "antd";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../services/auth";
import { useData, useWrite, currency, Extras } from "./shared";
function Options({ product, onClose, add }) {
  const id = product.productId;
  const variants = useQuery({
    queryKey: ["counter", "sizes", id],
    queryFn: () =>
      api("products/" + id + "/variants", "GET", undefined, { full: true }),
  });
  const extras = useData("toppings");
  const sizes =
    variants.data?.data.filter(
      (v) => v.status === "ACTIVE" && Number(v.available) > 0,
    ) ?? [];
  const links = variants.data?.meta.toppings ?? [],
    groups = variants.data?.meta.options ?? [];
  const toppings = links
    .map((l) => ({ ...l, ...extras.data?.find((t) => t.id === l.toppingId) }))
    .filter((t) => t.status === "ACTIVE");
  return (
    <Modal open onCancel={onClose} title={product.productName} footer={null}>
      {variants.isLoading || extras.isLoading ? (
        <Spin />
      ) : !sizes.length || extras.error ? (
        <Alert
          type="warning"
          message="Chưa có size khả dụng hoặc không tải được tùy chọn"
        />
      ) : (
        <Form
          layout="vertical"
          initialValues={{
            variantId: (sizes.find((v) => v.isDefault) ?? sizes[0]).id,
            qty: 1,
            note: "",
          }}
          onFinish={(v) =>
            add({
              productId: id,
              variantId: v.variantId,
              qty: v.qty,
              note: v.note,
              options: Object.fromEntries(
                groups.map((g, i) => [g.name, v["o" + i] ?? []]),
              ),
              toppings: toppings
                .map((t, i) => ({ toppingId: t.id, qty: v["t" + i] }))
                .filter((t) => t.qty),
            })
          }
        >
          <Form.Item name="variantId" label="Quy cách">
            <Radio.Group>
              {sizes.map((v) => (
                <Radio.Button key={v.id} value={v.id}>
                  {v.label} · {currency(v.price)}
                </Radio.Button>
              ))}
            </Radio.Group>
          </Form.Item>
          {groups.map((g, i) => (
            <Form.Item
              key={g.name}
              name={"o" + i}
              label={g.name}
              rules={[
                {
                  type: "array",
                  required: g.minSelect > 0,
                  min: g.minSelect,
                  max: g.maxSelect,
                },
              ]}
            >
              <Select
                mode="multiple"
                maxCount={g.maxSelect}
                options={g.options.map((value) => ({ value }))}
              />
            </Form.Item>
          ))}
          {toppings.map((t, i) => (
            <Form.Item
              key={t.id}
              name={"t" + i}
              initialValue={t.minQty}
              label={t.name + " · " + currency(t.price)}
            >
              <InputNumber precision={0} min={t.minQty} max={t.maxQty} />
            </Form.Item>
          ))}
          <Form.Item label="Số lượng" name="qty" rules={[{ required: true }]}>
            <InputNumber precision={0} min={1} max={100} />
          </Form.Item>
          <Form.Item label="Ghi chú" name="note">
            <Input maxLength={500} placeholder="Ví dụ, ít đá" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block>
            Thêm vào giỏ
          </Button>
        </Form>
      )}
    </Modal>
  );
}
export function Sale({ table, back, show }) {
  const [cart, setCart] = useState([]),
    [product, pick] = useState(),
    [q, search] = useState(""),
    [page, setPage] = useState(1),
    [category, setCategory] = useState();
  const { send, busy } = useWrite();
  const categories = useData("categories?limit=100");
  const params = new URLSearchParams({
    q,
    page,
    status: "ACTIVE",
    sort: "code",
    order: "asc",
    ...(category ? { category } : {}),
  });
  const menu = useQuery({
    queryKey: ["counter", "menu", params.toString()],
    queryFn: () => api("products?" + params, "GET", undefined, { full: true }),
  });
  const bill = useQuery({
    queryKey: ["quote", cart],
    queryFn: () => api("orders/quote", "POST", { items: cart }),
    enabled: !!cart.length,
    retry: false,
  });
  function submit() {
    const body = { items: cart, expectedTotal: bill.data.total };
    if (table.order)
      send(
        "orders/" + table.order.id + "/items",
        { ...body, version: table.order.version },
        "POST",
        show,
      );
    else
      send(
        "orders",
        {
          ...body,
          type: table.sessionId ? "DINE_IN" : "TAKEAWAY",
          tableSessionId: table.sessionId,
        },
        "POST",
        show,
      );
  }
  return (
    <div className="sale">
      <div>
        <div className="tools">
          {cart.length ? (
            <Popconfirm title="Bỏ giỏ hàng?" onConfirm={back}>
              <Button>← Sơ đồ</Button>
            </Popconfirm>
          ) : (
            <Button onClick={back}>← Sơ đồ</Button>
          )}
          <Input.Search
            placeholder="Tên hoặc mã món"
            allowClear
            onSearch={(v) => {
              search(v);
              setPage(1);
            }}
          />
          <Select
            placeholder="Nhóm món"
            allowClear
            options={categories.data
              ?.filter((c) => c.status === "ACTIVE")
              .map((c) => ({ value: c.id, label: c.name }))}
            onChange={(v) => {
              setCategory(v);
              setPage(1);
            }}
          />
        </div>
        {menu.error ? (
          <Alert type="error" message={menu.error.message} />
        ) : menu.isLoading ? (
          <Spin />
        ) : !menu.data.data.length ? (
          "Không có món phù hợp"
        ) : (
          <div className="tiles">
            {menu.data.data.map((p) => (
              <button
                className="tile"
                key={p.productId}
                disabled={Number(p.sellable) <= 0}
                onClick={() => pick(p)}
              >
                <span>{p.code}</span>
                <b>{p.productName}</b>
                {Number(p.sellable) > 0 ? currency(p.price) : "Hết món"}
              </button>
            ))}
          </div>
        )}
        <Pagination
          simple
          current={page}
          total={menu.data?.meta.total}
          onChange={setPage}
          showSizeChanger={false}
        />
      </div>
      <div className="ticket">
        <small>{table.order ? "THÊM MÓN" : "GIỎ HÀNG"}</small>
        <h2>{table.code ?? "Mang đi"}</h2>
        {!cart.length && "Chọn món từ thực đơn."}
        {bill.error && <Alert type="error" message={bill.error.message} />}
        {cart.map((c, i) => {
          const item = bill.data?.items[i];
          return (
            <div key={i} className="line">
              <b>
                {c.qty} ×{" "}
                {item ? item.name + " · " + item.label : "Món " + c.productId}
              </b>
              {item && (
                <>
                  <Extras item={item} />
                  {currency(item.qty * item.unitPrice)}
                </>
              )}
              <Button
                type="link"
                danger
                disabled={busy}
                onClick={() => setCart(cart.filter((_, j) => i !== j))}
              >
                Bỏ
              </Button>
            </div>
          );
        })}
        {!!cart.length && bill.data && (
          <>
            <h3>Tổng {currency(bill.data.total)}</h3>
            <Button
              block
              size="large"
              type="primary"
              loading={busy}
              disabled={bill.isFetching || bill.isError}
              onClick={submit}
            >
              {table.order ? "Gửi món thêm" : "Tạo đơn"}
            </Button>
          </>
        )}
      </div>
      {product && (
        <Options
          product={product}
          onClose={() => pick()}
          add={(line) => {
            setCart([...cart, line]);
            pick();
          }}
        />
      )}
    </div>
  );
}
