import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Input, InputNumber, Alert } from "antd";
import { api } from "../../services/auth";
import { labels, currency } from "../counter/shared";
import { readTable } from "./Table";
import "./advisor.css";

function session() {
  const key = "aroma.chat";
  const id = sessionStorage.getItem(key) ?? crypto.randomUUID();
  sessionStorage.setItem(key, id);
  return { "X-Chat-Session": id };
}
export default function Advisor({ cart }) {
  const [text, change] = useState(""),
    [budget, limit] = useState(),
    [result, set] = useState(),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [vote, voted] = useState("");
  const [history, remember] = useState(() =>
    JSON.parse(sessionStorage.getItem("aroma.history") || "[]"),
  );
  const panel = useRef(null);
  async function ask(query) {
    if (!query.trim() || busy) return;
    change(query);
    wait(true);
    fail("");
    voted("");
    set(null);
    try {
      const table = readTable(),
        orderToken = table?.orders?.[0];
      const data = await api(
        "ai/chat",
        "POST",
        {
          query,
          budget: budget || undefined,
          cart: cart.map(({ item }) => ({
            productId: item.productId,
            qty: item.qty,
          })),
          orderToken,
        },
        {
          headers: {
            ...session(),
            ...(orderToken ? { "X-Table-Token": "Bearer " + table.token } : {}),
          },
        },
      );
      const next = [
        { query, message: data.message, names: data.cards.map((c) => c.name) },
        ...history,
      ].slice(0, 10);
      sessionStorage.setItem("aroma.history", JSON.stringify(next));
      remember(next);
      set({ ...data, query });
      requestAnimationFrame(() => panel.current?.focus());
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  async function feedback(value) {
    try {
      await api(
        "ai/feedback",
        "POST",
        { messageId: result.messageId, feedback: value },
        { headers: session() },
      );
      voted(value);
    } catch (e) {
      fail(e.message);
    }
  }
  return (
    <section className="advisor">
      <div>
        <h1>Hỏi quầy</h1>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(text);
          }}
        >
          <label htmlFor="taste">Hôm nay bạn thích uống gì?</label>
          <Input.TextArea
            id="taste"
            value={text}
            maxLength={128}
            placeholder="Trà trái cây dưới 50k"
            rows={2}
            onChange={(e) => change(e.target.value)}
          />
          <label htmlFor="budget">Giá tối đa mỗi món (đ)</label>
          <div className="ask-row">
            <InputNumber
              id="budget"
              min={1}
              max={100000000}
              precision={0}
              placeholder="Không giới hạn"
              value={budget}
              onChange={limit}
            />
            <Button
              type="primary"
              htmlType="submit"
              loading={busy}
              disabled={!text.trim()}
            >
              Hỏi quầy
            </Button>
          </div>
        </form>
        <div className="quick">
          {[
            "Trà đào",
            "Không cà phê",
            "30k đến 50k",
            "Giỏ của tôi",
            ...(readTable()?.orders?.length ? ["Đơn của tôi"] : []),
          ].map((q) => (
            <button key={q} disabled={busy} onClick={() => ask(q)}>
              {q}
            </button>
          ))}
        </div>
        <p>
          AI có thể sai. Hãy hỏi nhân viên nếu bạn có dị ứng. Không nhập thông
          tin cá nhân.
        </p>
        {error && (
          <Alert
            message={error}
            type="error"
            action={<Button onClick={() => ask(text)}>Thử lại</Button>}
          />
        )}
      </div>
      <div ref={panel} tabIndex={-1} aria-live="polite" className="slip">
        <div className="slip-head">
          AROMA COFFEE <span>PHIẾU TƯ VẤN</span>
        </div>
        {busy ? (
          <p>Đang xem thực đơn…</p>
        ) : result ? (
          <>
            <h2>{result.query}</h2>
            <p>{result.message}</p>
            {result.status && (
              <strong>{labels[result.status] ?? result.status}</strong>
            )}
            {result.quantity !== undefined && (
              <Link to="/cart">Xem giỏ · {result.quantity} món</Link>
            )}
            {result.cards.map((c, i) => (
              <article key={c.productId}>
                <small>
                  0{i + 1} / {c.size} · {c.reason}
                </small>
                <div>
                  <h2>{c.name}</h2>
                  <b>{currency(c.price)}</b>
                </div>
                <p>{c.ingredients.join(", ") || "Chưa rõ thành phần"}</p>
                {c.preview && (
                  <Link to={"/menu/" + c.slug + "?size=" + c.preview.variantId}>
                    Chọn cỡ và topping →
                  </Link>
                )}
              </article>
            ))}
            <div className="quick">
              {vote ? (
                "Cảm ơn bạn đã nhận xét."
              ) : (
                <>
                  <button onClick={() => feedback("helpful")}>Hữu ích</button>
                  <button onClick={() => feedback("unhelpful")}>
                    Chưa phù hợp
                  </button>
                </>
              )}
            </div>
          </>
        ) : (
          <>
            <h2>Chọn theo gu của bạn</h2>
            <p>
              Gửi tên món, khoảng giá hoặc yêu cầu không có cà phê. Quầy sẽ kiểm
              tra các kích cỡ đang bán.
            </p>
          </>
        )}
        <Link to="/menu">Xem thực đơn</Link>
      </div>
      {!!history.length && (
        <details>
          <summary>Lịch sử phiên · {history.length}</summary>
          {history.map((h, i) => (
            <p key={i}>
              <button onClick={() => ask(h.query)}>{h.query} ↻</button>
              <br />
              {h.message} {h.names.join(", ")}
            </p>
          ))}
          <Button
            onClick={() => {
              remember([]);
              set(null);
              sessionStorage.removeItem("aroma.chat");
              sessionStorage.removeItem("aroma.history");
            }}
          >
            Xóa trên thiết bị
          </Button>
        </details>
      )}
    </section>
  );
}
