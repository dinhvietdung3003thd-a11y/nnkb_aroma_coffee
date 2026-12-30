import { Finance } from "./Finance";
import { Tabs } from "antd";
import { Checkout } from "./Checkout";
import { api } from "../../services/auth";
import { message } from "antd";
import { useEffect, useState, useRef } from "react";
import {
  Alert,
  Button,
  Select,
  Input,
  InputNumber,
  Modal,
  Tag,
  Spin,
  Switch,
} from "antd";
import { Floor } from "./Floor";
import { Sale } from "./Sale";
import {
  currency,
  labels,
  Extras,
  useRealtime,
  useData,
  useWrite,
} from "./shared";
import "./counter.css";
function Detail({ cashier, id, manage, add, close }) {
  const { data: o, error } = useData("orders/" + id);
  const { busy, send } = useWrite();
  const [edit, setEdit] = useState(),
    [reason, setReason] = useState("");
  const path = "orders/" + id;
  if (!o)
    return error ? <Alert type="error" message={error.message} /> : <Spin />;
  const mutable =
    !Number(o.billed) &&
    o.paymentStatus === "UNPAID" &&
    !["COMPLETED", "CANCELLED"].includes(o.status);
  async function confirmOrder() {
    try {
      const active = o.items
        .filter((r) => r.status !== "CANCELLED")
        .map((r) => r.snapshot);
      const items = active.map(
        ({ productId, variantId, qty, note, options, toppings }) => ({
          productId,
          variantId,
          qty,
          note,
          options,
          toppings: toppings.map(({ toppingId, qty }) => ({ toppingId, qty })),
        }),
      );
      const latest = await api("orders/quote", "POST", { items });
      const prices = latest.items.map((v) => v.unitPrice);
      const submit = () =>
        send(path + "/confirm", { version: o.version, prices });
      if (prices.some((price, i) => price !== active[i].unitPrice))
        Modal.confirm({
          title: "Xác nhận giá mới " + currency(latest.total),
          content: latest.items.map((line, i) => (
            <div key={i}>
              {line.name} · {currency(active[i].unitPrice)} →{" "}
              {currency(line.unitPrice)}
            </div>
          )),
          onOk: submit,
          okText: "Gửi pha chế",
          cancelText: "Quay lại",
        });
      else await submit();
    } catch (error) {
      message.error(error.message);
    }
  }
  function cancel(item) {
    setReason("");
    setEdit({
      cancel: true,
      path: path + (item ? "/items/" + item.id : "") + "/cancel",
      version: (item ?? o).version,
    });
  }
  return (
    <div className="ticket">
      <div className="tools">
        <Button onClick={close}>← Quay lại</Button>
        <b>{o.code.slice(0, 11)}</b>
        <Tag>{labels[o.status]}</Tag>
        <Tag>{o.paymentStatus}</Tag>
      </div>
      {o.items.map((i) => (
        <div key={i.id} className="line">
          <b>
            {i.snapshot.qty} × {i.snapshot.name} · {i.snapshot.label}
          </b>{" "}
          · {currency(i.snapshot.qty * i.snapshot.unitPrice)}
          <Extras item={i.snapshot} />
          <div className="tools">
            <Tag>{labels[i.status]}</Tag>
            {mutable && i.status === "PENDING" && (
              <Button
                onClick={() =>
                  setEdit({
                    path: path + "/items/" + i.id,
                    version: i.version,
                    qty: i.snapshot.qty,
                    note: i.snapshot.note,
                  })
                }
              >
                Sửa món
              </Button>
            )}
            {manage &&
              mutable &&
              ["PENDING", "QUEUED", "PREPARING", "READY"].includes(
                i.status,
              ) && (
                <Button danger onClick={() => cancel(i)}>
                  {["PREPARING", "READY"].includes(i.status)
                    ? "Hủy và ghi hao hụt"
                    : "Hủy món"}
                </Button>
              )}
            {i.status === "READY" && (
              <Button
                loading={busy}
                onClick={() =>
                  send("order-items/" + i.id + "/serve", { version: i.version })
                }
              >
                Đã phục vụ
              </Button>
            )}
          </div>
        </div>
      ))}
      <h2>{currency(o.total)}</h2>
      <div className="tools">
        {mutable && o.status === "PENDING" && (
          <Button type="primary" loading={busy} onClick={confirmOrder}>
            Gửi pha chế
          </Button>
        )}
        {mutable && (
          <Button
            onClick={() =>
              add({
                sessionId: o.tableSessionId,
                code: o.code.slice(0, 11),
                order: o,
              })
            }
          >
            Thêm món
          </Button>
        )}
        {mutable &&
          manage &&
          o.items.every((i) =>
            ["PENDING", "QUEUED", "CANCELLED"].includes(i.status),
          ) && (
            <Button danger onClick={() => cancel()}>
              Hủy đơn
            </Button>
          )}
        {o.status === "SERVED" && o.paymentStatus === "PAID" && (
          <Button
            type="primary"
            onClick={() => send(path + "/complete", { version: o.version })}
          >
            Hoàn tất
          </Button>
        )}
      </div>
      {cashier &&
        (o.prepay === true || o.status === "SERVED" || Number(o.billed) > 0) &&
        !["PENDING", "CANCELLED"].includes(o.status) && <Checkout order={o} />}
      <details>
        <summary>Lịch sử đơn</summary>
        {o.events.map((e, i) => (
          <div key={i}>
            {new Date(e.atTime).toLocaleString("vi-VN")} ·{" "}
            {e.itemId ? "Món #" + e.itemId : "Đơn"} · {labels[e.toState]}{" "}
            {e.reason}
          </div>
        ))}
      </details>
      {edit && (
        <Modal
          open
          title={edit.cancel ? "Lý do hủy" : "Sửa món"}
          onCancel={() => setEdit()}
          okText="Xác nhận"
          confirmLoading={busy}
          okButtonProps={{
            disabled: edit.cancel ? reason.trim().length < 2 : !edit.qty,
          }}
          onOk={() =>
            send(
              edit.path,
              {
                version: edit.version,
                ...(edit.cancel
                  ? { reason }
                  : { qty: edit.qty, note: edit.note }),
              },
              edit.cancel ? "POST" : "PATCH",
              () => setEdit(),
            )
          }
        >
          {edit.cancel ? (
            <Input.TextArea
              value={reason}
              maxLength={250}
              onChange={(e) => setReason(e.target.value)}
            />
          ) : (
            <>
              <InputNumber
                min={1}
                max={100}
                precision={0}
                value={edit.qty}
                onChange={(qty) => setEdit({ ...edit, qty })}
              />
              <Input
                value={edit.note}
                maxLength={500}
                onChange={(e) => setEdit({ ...edit, note: e.target.value })}
              />
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
function Orders({ show }) {
  const [filter, set] = useState({}),
    [stack, push] = useState([]);
  const before = stack.at(-1);
  const { data, error } = useData(
    "orders?" +
      new URLSearchParams({ ...filter, ...(before ? { before } : {}) }),
  );
  const tables = useData("tables");
  function change(k, v) {
    const next = { ...filter };
    if (v) next[k] = v;
    else delete next[k];
    set(next);
    push([]);
  }
  return (
    <>
      <div className="tools">
        <Input
          type="date"
          aria-label="Ngày"
          onChange={(e) => change("date", e.target.value)}
        />
        <Select
          allowClear
          placeholder="Bàn"
          options={tables.data?.map((t) => ({ value: t.id, label: t.code }))}
          onChange={(v) => change("table", v)}
        />
        <Input
          placeholder="ID nhân viên"
          inputMode="numeric"
          onChange={(e) => change("employee", e.target.value)}
        />
        <Select
          allowClear
          placeholder="Trạng thái"
          options={[
            "PENDING",
            "CONFIRMED",
            "PREPARING",
            "READY",
            "SERVED",
            "COMPLETED",
            "CANCELLED",
          ].map((value) => ({ value, label: labels[value] }))}
          onChange={(v) => change("status", v)}
        />
      </div>
      {error ? (
        <Alert type="error" message={error.message} />
      ) : !data ? (
        <Spin />
      ) : !data.length ? (
        "Không có đơn"
      ) : (
        data.map((o) => (
          <button className="summary" key={o.id} onClick={() => show(o)}>
            <b>
              {o.tableCode ?? "Mang đi"} · {o.code.slice(0, 11)}
            </b>
            <span>
              {new Date(o.createdAt).toLocaleString("vi-VN")} · {o.employee} #
              {o.employeeId}
            </span>
            <Tag>{labels[o.status]}</Tag>
            <b>{currency(o.total)}</b>
          </button>
        ))
      )}
      <div className="tools">
        <Button disabled={!before} onClick={() => push(stack.slice(0, -1))}>
          Trước
        </Button>
        <Button
          disabled={data?.length !== 50}
          onClick={() => push([...stack, data.at(-1).id])}
        >
          Sau
        </Button>
      </div>
    </>
  );
}
function Kitchen({ serve }) {
  const { data, error } = useData("kitchen/tickets");
  const { send, busy } = useWrite();
  const [station, setStation] = useState(),
    [now, tick] = useState(Date.now()),
    audio = useRef(),
    last = useRef(new Set());
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => {
      clearInterval(timer);
      audio.current?.close();
    };
  }, []);
  useEffect(() => {
    if (!data) return;
    if (audio.current && data.some((r) => !last.current.has(r.id))) {
      const ctx = audio.current,
        tone = ctx.createOscillator(),
        gain = ctx.createGain();
      gain.gain.value = 0.06;
      tone.connect(gain).connect(ctx.destination);
      tone.start();
      tone.stop(ctx.currentTime + 0.16);
    }
    last.current = new Set(data.map((r) => r.id));
  }, [data]);
  const list = data?.filter((r) => !station || r.station === station) ?? [];
  return (
    <>
      <div className="tools">
        <Select
          allowClear
          placeholder="Tất cả trạm"
          onChange={setStation}
          options={[
            { value: "BAR", label: "Quầy pha" },
            { value: "FOOD", label: "Bếp" },
          ]}
        />
        <Switch
          onChange={(v) => {
            audio.current?.close();
            audio.current = v ? new AudioContext() : null;
          }}
        />{" "}
        Báo món mới
      </div>
      {error ? (
        <Alert type="error" message={error.message} />
      ) : !data ? (
        <Spin />
      ) : (
        <div className="lanes">
          {["QUEUED", "PREPARING", "READY"].map((state, index) => {
            const rows = list.filter((r) => r.status === state);
            return (
              <div key={state}>
                <h3>
                  {labels[state]} · {rows.length}
                </h3>
                {rows.map((r) => {
                  const elapsed = Math.max(
                    0,
                    Math.floor((now - new Date(r.createdAt)) / 1000),
                  );
                  return (
                    <div className={"ticket " + state} key={r.id}>
                      <small>
                        {r.tableCode ?? "Mang đi"} · {r.code.slice(0, 11)}
                      </small>
                      <h3>
                        {r.qty} × {r.name} · {r.label}
                      </h3>
                      <Extras item={r} />
                      <div className="tools">
                        <b>
                          {Math.floor(elapsed / 60)}:
                          {String(elapsed % 60).padStart(2, "0")}
                        </b>
                        {(index < 2 || serve) && (
                          <Button
                            type="primary"
                            loading={busy}
                            onClick={() =>
                              send(
                                "order-items/" +
                                  r.id +
                                  "/" +
                                  ["start", "ready", "serve"][index],
                                { version: r.version },
                              )
                            }
                          >
                            {["Bắt đầu", "Đã xong", "Đã phục vụ"][index]}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
export default function Counter({ page, user }) {
  const online = useRealtime(),
    [table, choose] = useState(),
    [id, select] = useState(new URLSearchParams(location.search).get("id"));
  const can = (p) => user.permissions.includes(p);
  function show(o) {
    choose();
    select(o.id);
  }
  return (
    <div className="counter">
      <Tag color={online ? "green" : "gold"}>
        {online ? "Trực tuyến" : "Đồng bộ định kỳ"}
      </Tag>
      {page === "kds" ? (
        <Kitchen serve={can("order.update")} />
      ) : table ? (
        <Sale table={table} back={() => choose()} show={show} />
      ) : id ? (
        <Detail
          cashier={can("payment.create")}
          id={id}
          manage={can("order.cancel")}
          add={choose}
          close={() => select()}
        />
      ) : page === "orders" ? (
        <Tabs
          defaultActiveKey={
            new URLSearchParams(location.search).has("invoice")
              ? "invoices"
              : "sales"
          }
          items={[
            {
              key: "sales",
              label: "Danh sách",
              children: <Orders show={show} />,
            },
            ...[
              ["invoices", "Hóa đơn", "invoice.read"],
              ["payments", "Giao dịch", "payment.reconcile"],
              ["refunds", "Hoàn tiền", "payment.refund"],
              ["reconciliation-cases", "Đối soát", "payment.reconcile"],
            ]
              .filter(([, , permission]) => can(permission))
              .map(([key, label]) => ({
                key,
                label,
                children: <Finance user={user} kind={key} />,
              })),
          ]}
        />
      ) : (
        <Floor choose={choose} manage={can("table.manage")} />
      )}
    </div>
  );
}
