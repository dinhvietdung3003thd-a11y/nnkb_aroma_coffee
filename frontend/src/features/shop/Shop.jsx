import Advisor from "./Advisor";
import { Forms, Member } from "./Member";
import { Verify, Submit, Track, readTable } from "./Table";
import { useEffect, useState } from "react";
import {
  Routes,
  Route,
  Link,
  NavLink,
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
import "./shop.css";

export const price = (n) => Number(n).toLocaleString("vi-VN") + " ₫";
export function stored(key, initial) {
  try {
    return JSON.parse(sessionStorage.getItem("aroma." + key)) ?? initial;
  } catch {
    return initial;
  }
}
export function save(key, data) {
  sessionStorage.setItem("aroma." + key, JSON.stringify(data));
}
function Phin() {
  return (
    <svg
      className="phin"
      viewBox="0 0 420 408"
      role="img"
      aria-label="Phin cà phê nhỏ giọt vào ly sữa đá"
    >
      <ellipse cx="207" cy="368" rx="171" ry="20" fill="#173e34" />
      <g stroke="#f9e6b9" strokeWidth="3" strokeLinejoin="round">
        <path fill="#407660" d="M103 145L126 348Q207 389 288 348L311 145Z" />
        <path fill="#edbd78" d="M128 287L136 341Q207 373 278 341L286 287Z" />
        <path
          fill="#34241e"
          d="M120 219Q160 204 200 222T294 216L284 299Q266 281 240 307T178 299T130 312Z"
        />
        <g fill="#90b5a1" opacity=".8">
          <rect
            x="138"
            y="200"
            width="53"
            height="56"
            rx="10"
            transform="rotate(-18 160 220)"
          />
          <rect
            x="216"
            y="220"
            width="55"
            height="56"
            rx="10"
            transform="rotate(25 243 244)"
          />
        </g>
        <path fill="none" d="M124 165L137 271M276 310L272 335" />
        <path fill="#d89654" d="M115 39L127 140H288L300 39Z" />
        <path fill="none" d="M296 62Q363 48 348 93Q341 113 292 109" />
        <path fill="#f9e6b9" d="M134 49L148 130H172L161 49Z" />
        <ellipse cx="207" cy="141" rx="137" ry="14" fill="#c07744" />
        <ellipse cx="207" cy="40" rx="106" ry="16" fill="#d89654" />
        <path d="M195 39L190 18Q207 10 224 18L219 39Z" fill="#34241e" />
        <path
          d="M207 166Q190 189 207 192Q224 189 207 166"
          fill="#34241e"
          strokeWidth="1"
        />
        <g fill="none" strokeLinecap="round">
          <path d="M47 233q-21-26 0-52t-1-47M70 210q-14-18 0-34M359 295q21-25 0-50t1-45" />
        </g>
      </g>
    </svg>
  );
}
function Home() {
  return (
    <section className="brew">
      <div>
        <h1>
          Cà phê phin
          <br />
          sữa đá
        </h1>
        <p>Chọn món, chỉnh lượng đá và gửi đơn ngay tại bàn.</p>
        <Link className="brew-link" to="/menu">
          Xem thực đơn
        </Link>
      </div>
      <Phin />
    </section>
  );
}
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
export default function Shop() {
  const { data: features } = useQuery({
    queryKey: ["features"],
    queryFn: () => api("ai/features"),
    retry: false,
  });
  const [cart, set] = useState(() => stored("cart", []));
  const nav = useNavigate(),
    location = useLocation();
  function update(rows) {
    set(rows);
    save("cart", rows);
  }
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);
  return (
    <div className="shop">
      <header>
        <Link to="/">Aroma Coffee</Link>
        <nav>
          <NavLink to="/menu">Thực đơn</NavLink>
          {features?.chat && <NavLink to="/ask">Hỏi quầy</NavLink>}
          <NavLink to="/cart">
            Giỏ ({cart.reduce((n, r) => n + r.item.qty, 0)})
          </NavLink>
          {readTable()?.orders.length > 0 && (
            <NavLink to="/track">Theo dõi đơn</NavLink>
          )}
          <NavLink to="/booking">Đặt bàn</NavLink>
          <NavLink to="/contact">Liên hệ</NavLink>
          <NavLink to="/member">Tài khoản</NavLink>
        </nav>
      </header>
      <Routes>
        <Route index element={<Home />} />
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
    </div>
  );
}
