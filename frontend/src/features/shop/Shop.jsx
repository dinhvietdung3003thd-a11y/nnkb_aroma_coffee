import { lazy, useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../../services/auth";
import "./shop.css";
const Pages = lazy(() => import("./Pages"));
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
export default function Shop() {
  const { data: features } = useQuery({
    queryKey: ["features"],
    queryFn: () => api("ai/features"),
    retry: false,
  });
  const [cart, set] = useState(() => stored("cart", []));
  const location = useLocation();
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
          {stored("table", null)?.orders?.length > 0 && (
            <NavLink to="/track">Theo dõi đơn</NavLink>
          )}
          <NavLink to="/booking">Đặt bàn</NavLink>
          <NavLink to="/contact">Liên hệ</NavLink>
          <NavLink to="/member">Tài khoản</NavLink>
        </nav>
      </header>
      <div role="main">
        {location.pathname === "/" ? (
          <Home />
        ) : (
          <Pages features={features} cart={cart} update={update} />
        )}
      </div>
    </div>
  );
}
