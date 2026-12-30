import Advisor from "./Advisor";
import { Forms, Member } from "./Member";
import { Verify, Submit, Track } from "./Table";

import {
  Routes,
  Route,
  Link,
  useParams,
  useNavigate,
  useLocation,
} from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Button,
  Alert,
  Form,
  Input,
  InputNumber,
  Radio,
  Select,
  Spin,
} from "antd";
import { api } from "../../services/auth";
import { Search } from "../Search";

export const price = (n) => Number(n).toLocaleString("vi-VN") + " ₫";
function Detail({ add }) {
  const { slug } = useParams();
  const selected = new URLSearchParams(useLocation().search).get("size");
  const { data: p, error } = useQuery({
    queryKey: ["drink", slug],
    queryFn: () => api("public/products/" + encodeURIComponent(slug)),
    retry: false,
  });
  if (error) return <Alert type="error" message={error.message} />;
  if (!p) return <Spin />;
  const sizes = p.variants.filter((v) => v.available);
  return (
    <div className="drink">
      <div>
        <Link to="/menu">Thực đơn</Link>
        <h1>{p.productName}</h1>
        <p>{p.description}</p>
        {!!p.allergens?.length && (
          <p>Dị ứng cần lưu ý: {p.allergens.join(", ")}</p>
        )}
        {p.image && <img alt={p.productName} src={p.image} />}
      </div>
      {!sizes.length ? (
        <Alert type="info" message="Món này tạm hết" />
      ) : (
        <Form
          layout="vertical"
          initialValues={{
            variantId: sizes.find((v) => v.id === selected)?.id ?? sizes[0].id,
            qty: 1,
            note: "",
          }}
          onFinish={(v) => {
            const size = sizes.find((x) => x.id === v.variantId);
            const extras = p.toppings
              .map((t, i) => ({ ...t, qty: v["t" + i] ?? 0 }))
              .filter((t) => t.qty);
            const item = {
              productId: p.productId,
              variantId: size.id,
              qty: v.qty,
              note: v.note,
              options: Object.fromEntries(
                p.options.map((o, i) => [o.name, v["o" + i] ?? []]),
              ),
              toppings: extras.map((t) => ({ toppingId: t.id, qty: t.qty })),
            };
            add({
              item,
              name: p.productName,
              size: size.label,
              extras: extras.map((t) => t.name + " × " + t.qty),
              unit:
                size.price + extras.reduce((n, t) => n + t.qty * t.price, 0),
            });
          }}
        >
          <Form.Item name="variantId" label="Kích cỡ">
            <Radio.Group
              options={sizes.map((x) => ({
                value: x.id,
                label: x.label + " · " + price(x.price),
              }))}
            />
          </Form.Item>
          {p.options.map((o, i) => (
            <Form.Item
              key={o.name}
              name={"o" + i}
              label={o.name}
              rules={[
                {
                  type: "array",
                  required: o.minSelect > 0,
                  min: o.minSelect,
                  max: o.maxSelect,
                  message: "Chọn từ " + o.minSelect + " đến " + o.maxSelect,
                },
              ]}
            >
              <Select
                mode="multiple"
                maxCount={o.maxSelect}
                options={o.choices.map((value) => ({ value }))}
              />
            </Form.Item>
          ))}
          {p.toppings.map((x, i) => (
            <Form.Item
              key={x.id}
              name={"t" + i}
              label={x.name + " · " + price(x.price)}
              initialValue={x.minQty}
              rules={[{ required: true }]}
            >
              <InputNumber min={x.minQty} max={x.maxQty} precision={0} />
            </Form.Item>
          ))}
          <Form.Item name="qty" label="Số lượng" rules={[{ required: true }]}>
            <InputNumber min={1} max={100} precision={0} />
          </Form.Item>
          <Form.Item name="note" label="Ghi chú cho quầy">
            <Input maxLength={500} placeholder="Ví dụ, ít đá" />
          </Form.Item>
          <Button size="large" type="primary" htmlType="submit" block>
            Thêm vào giỏ
          </Button>
        </Form>
      )}
    </div>
  );
}
function Cart({ cart, update }) {
  const total = cart.reduce((n, r) => n + r.unit * r.item.qty, 0);
  return (
    <section className="basket">
      <h1>Giỏ hàng</h1>
      {!cart.length && (
        <p>Giỏ đang trống. Chọn một món trong thực đơn để bắt đầu.</p>
      )}
      {cart.map(({ item, name, size, unit, extras }, i) => (
        <article key={i}>
          <div>
            <h2>{name}</h2>
            <p>
              {[
                size,
                ...Object.values(item.options).flat(),
                ...extras,
                item.note,
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
          <strong>{price(unit * item.qty)}</strong>
          <InputNumber
            aria-label={"Số lượng " + name}
            min={1}
            max={100}
            precision={0}
            value={item.qty}
            onChange={(qty) =>
              qty &&
              update(
                cart.map((r, j) =>
                  j === i ? { ...r, item: { ...item, qty } } : r,
                ),
              )
            }
          />
          <Button
            type="text"
            danger
            onClick={() => update(cart.filter((_, j) => j !== i))}
          >
            Bỏ món
          </Button>
        </article>
      ))}
      {cart.length > 0 && (
        <>
          <h2>Tạm tính {price(total)}</h2>
          <Submit cart={cart} total={total} update={update} />
        </>
      )}
      <Link to="/menu">Xem thực đơn</Link>
    </section>
  );
}
export default function Pages({ features, cart, update }) {
  const nav = useNavigate(),
    location = useLocation();
  return (
    <Routes>
      <Route path="booking" element={<Forms key="booking" booking />} />
      <Route path="contact" element={<Forms key="contact" />} />
      <Route path="member" element={<Member />} />
      <Route path="qr/:table" element={<Verify />} />
      <Route path="track" element={<Track />} />
      <Route
        path="ask"
        element={
          features?.chat ? (
            <Advisor cart={cart} />
          ) : features ? (
            <Link to="/menu">Xem thực đơn</Link>
          ) : (
            <Spin />
          )
        }
      />
      <Route path="menu" element={<Search natural={features?.natural} />} />
      <Route
        path="menu/:slug"
        element={
          <Detail
            key={location.pathname}
            add={(r) => {
              update([...cart, r]);
              nav("/cart");
            }}
          />
        }
      />
      <Route path="cart" element={<Cart cart={cart} update={update} />} />
      <Route path="*" element={<Link to="/">Về trang chủ</Link>} />
    </Routes>
  );
}
