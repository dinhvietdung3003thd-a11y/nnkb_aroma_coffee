import { useState, useEffect } from "react";
import {
  Button,
  Input,
  InputNumber,
  Form,
  Modal,
  Alert,
  Radio,
  QRCode,
  Popconfirm,
  Select,
  Tag,
  message,
} from "antd";
import { useWrite, currency, useData } from "./shared";
import { api } from "../../services/auth";
const amount = <InputNumber min={1} precision={0} style={{ width: "100%" }} />;
function Shift() {
  const { send, busy } = useWrite();
  return (
    <Form
      name="openShift"
      aria-label="Mở ca tại quầy"
      layout="inline"
      onFinish={(d) => send("shifts/open", d)}
    >
      <Form.Item
        name="openingCash"
        label="Tiền đầu ca"
        rules={[{ required: true }]}
      >
        <InputNumber min={0} precision={0} />
      </Form.Item>
      <Button htmlType="submit" loading={busy}>
        Mở ca
      </Button>
    </Form>
  );
}
function Split({ benefits, order, send, busy, close }) {
  const [mode, change] = useState("amount"),
    [count, setCount] = useState(2);
  const lines = order.items.filter((i) => i.status !== "CANCELLED");
  function submit(v) {
    const parts = Array.from({ length: count }, (_, i) =>
      mode === "amount"
        ? v["amount" + i]
        : lines
            .map((line) => ({ itemId: line.id, qty: v[i + "-" + line.id] }))
            .filter((r) => r.qty),
    );
    send(
      "orders/" + order.id + "/bills/split",
      {
        version: order.version,
        ...benefits,
        [mode === "amount" ? "amounts" : "groups"]: parts,
      },
      "POST",
      close,
    );
  }
  return (
    <Modal
      open
      title={"Chia " + currency(order.total)}
      footer={null}
      onCancel={close}
    >
      <div className="tools">
        <Radio.Group
          value={mode}
          onChange={(e) => change(e.target.value)}
          options={[
            { label: "Số tiền", value: "amount" },
            { label: "Theo món", value: "items" },
          ]}
        />
        Số bill{" "}
        <InputNumber
          min={2}
          max={50}
          precision={0}
          value={count}
          onChange={(n) => setCount(n ?? 2)}
        />
      </div>
      <Form layout="vertical" key={mode + count} onFinish={submit}>
        {Array.from({ length: count }, (_, i) => (
          <div key={i}>
            <h3>Bill {i + 1}</h3>
            {mode === "amount" ? (
              <Form.Item
                initialValue={
                  Math.floor(order.total / count) +
                  (i < order.total % count ? 1 : 0)
                }
                name={"amount" + i}
                rules={[{ required: true }]}
              >
                {amount}
              </Form.Item>
            ) : (
              lines.map((line) => (
                <Form.Item
                  key={line.id}
                  label={line.snapshot.name + " × " + line.snapshot.qty}
                  name={i + "-" + line.id}
                >
                  <InputNumber min={0} max={line.snapshot.qty} precision={0} />
                </Form.Item>
              ))
            )}
          </div>
        ))}
        <Button htmlType="submit" loading={busy}>
          Xác nhận chia
        </Button>
      </Form>
    </Modal>
  );
}
function QR({ id, send }) {
  const { data, error, refetch } = useData("payment-attempts/" + id);
  const [now, tick] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 1000);
    const poll = setInterval(() => refetch(), 6000);
    return () => {
      clearInterval(timer);
      clearInterval(poll);
    };
  }, [refetch]);
  if (!data) return error?.message ?? "Đang kiểm tra…";
  const seconds = Math.max(
    0,
    Math.ceil((Date.parse(data.expiresAt) - now) / 1000),
  );
  return (
    <div>
      <h3>
        {currency(data.amountVnd)} · {data.description}
      </h3>
      {data.qrPayload && seconds > 0 ? (
        <>
          <QRCode value={data.qrPayload} size={188} />
          <div>Còn {seconds} giây</div>
        </>
      ) : (
        <Alert
          type="warning"
          message={
            seconds
              ? "Chờ đối soát · " + data.status
              : "Đã hết thời gian hiển thị. Chờ xác minh."
          }
        />
      )}
      {["PENDING", "PARTIAL"].includes(data.status) && (
        <Popconfirm
          title="Hủy liên kết payOS?"
          onConfirm={() =>
            send("payment-attempts/" + id + "/cancel", {
              reason: "Thu ngân hủy liên kết tại quầy",
            })
          }
        >
          <Button>Hủy liên kết</Button>
        </Popconfirm>
      )}
    </div>
  );
}
export function Print({ id }) {
  const [width, setWidth] = useState("80");
  async function print() {
    try {
      const blob = await api(
        "invoices/" + id + "/pdf?width=" + width,
        "GET",
        undefined,
        { blob: true },
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 120000);
    } catch (e) {
      message.error(e.message);
    }
  }
  return (
    <div className="tools">
      <Select
        value={width}
        onChange={setWidth}
        options={["58", "80"].map((value) => ({ value, label: value + " mm" }))}
      />
      <Button onClick={print}>In / PDF</Button>
    </div>
  );
}
function Payment({ bill, shift }) {
  const { send, busy } = useWrite();
  const [method, set] = useState("cash-payment"),
    [form] = Form.useForm();
  const tender = Form.useWatch("tenderedVnd", form),
    allocation = Form.useWatch("allocationVnd", form);
  const due = Number(bill.total) - Number(bill.paid);
  function submit(v) {
    const body = {
      billVersion: bill.version,
      allocationVnd: v.allocationVnd,
      ...(method === "payment-attempts"
        ? { method: "PAYOS" }
        : { shiftId: shift, ...v }),
    };
    send("bills/" + bill.id + "/" + method, body, "POST", (result) => {
      if (result.change !== undefined)
        Modal.success({
          title: "Đã thu " + currency(result.applied),
          content: "Tiền trả lại " + currency(result.change),
        });
    });
  }
  return (
    <div className="line">
      <b>
        {bill.code.slice(0, 10)} · {currency(bill.total)}
      </b>{" "}
      <Tag>{bill.status}</Tag>
      {bill.invoiceId && <Print id={bill.invoiceId} />}
      {bill.status === "OPEN" && (
        <Button
          loading={busy}
          onClick={() =>
            send("bills/" + bill.id + "/lock", { version: bill.version })
          }
        >
          Khóa bill
        </Button>
      )}
      {bill.attemptId ? (
        <QR id={bill.attemptId} send={send} />
      ) : (
        bill.status === "LOCKED" && (
          <>
            <h3>Còn thu {currency(due)}</h3>
            <Radio.Group
              value={method}
              onChange={(e) => set(e.target.value)}
              options={[
                { value: "cash-payment", label: "Tiền mặt" },
                { value: "manual-transfer", label: "Đã kiểm tra chuyển khoản" },
                { value: "payment-attempts", label: "QR payOS" },
              ]}
            />
            <Form
              form={form}
              key={method + bill.version}
              layout="vertical"
              preserve={false}
              onFinish={submit}
              initialValues={{ allocationVnd: due }}
            >
              <Form.Item
                label="Thu lần này"
                name="allocationVnd"
                rules={[{ required: true, type: "number", min: 1, max: due }]}
              >
                {amount}
              </Form.Item>
              {method === "cash-payment" ? (
                <>
                  <Form.Item
                    label="Khách đưa"
                    name="tenderedVnd"
                    rules={[
                      {
                        required: true,
                        type: "number",
                        min: allocation ?? due,
                      },
                    ]}
                  >
                    {amount}
                  </Form.Item>
                  Tiền thừa{" "}
                  {currency(Math.max(0, (tender ?? 0) - (allocation ?? due)))}
                </>
              ) : (
                method === "manual-transfer" && (
                  <>
                    <Form.Item
                      label="Số tiền đã nhận"
                      name="amountVnd"
                      rules={[{ required: true }]}
                    >
                      {amount}
                    </Form.Item>
                    <Form.Item
                      name="reference"
                      label="Mã giao dịch ngân hàng"
                      rules={[{ required: true, min: 4 }]}
                    >
                      <Input />
                    </Form.Item>
                    <Form.Item
                      name="proof"
                      label="Tham chiếu chứng từ đã kiểm tra"
                      rules={[{ required: true, min: 5 }]}
                    >
                      <Input />
                    </Form.Item>
                  </>
                )
              )}
              <div className="tools">
                <Button
                  htmlType="submit"
                  loading={busy}
                  type="primary"
                  disabled={!shift}
                >
                  {method === "payment-attempts" ? "Tạo QR" : "Xác nhận đã thu"}
                </Button>
              </div>
            </Form>
          </>
        )
      )}
    </div>
  );
}
export function Checkout({ order }) {
  const path = "orders/" + order.id + "/bills";
  const { data: bills, error } = useData(path);
  const shifts = useData("shifts");
  const { send, busy } = useWrite();

  const [reason, explain] = useState("");
  if (!bills || !shifts.data)
    return error?.message ?? shifts.error?.message ?? null;
  return (
    <div className="ticket">
      <small>THANH TOÁN</small>
      {!shifts.data?.length && <Shift />}
      {!bills.length ? (
        <Prepare
          key={order.id + "-" + order.version}
          order={order}
          path={path}
          send={send}
          busy={busy}
        />
      ) : (
        bills.map((b) => (
          <Payment key={b.id} bill={b} shift={shifts.data?.[0]?.id} />
        ))
      )}
      {!!bills.length &&
        order.paymentStatus === "UNPAID" &&
        bills.every((b) => !b.attemptId) && (
          <Popconfirm
            title="Hủy toàn bộ nhóm bill chưa thu?"
            description={
              <Input
                placeholder="Lý do hủy"
                onChange={(e) => explain(e.target.value)}
              />
            }
            onConfirm={() =>
              send("bills/" + bills[0].id + "/void", {
                version: bills[0].version,
                reason,
              })
            }
          >
            <Button danger>Hủy nhóm bill</Button>
          </Popconfirm>
        )}
    </div>
  );
}

function Prepare({ order, path, send, busy }) {
  const [split, set] = useState(false),
    [q, find] = useState(""),
    [customerId, pick] = useState(),
    [input, type] = useState(""),
    [quote, show] = useState(),
    [loading, wait] = useState(false);
  const customers = useData(
    "customers?q=" + encodeURIComponent(q),
    q.trim().length >= 2,
  );
  const codes = input
    .trim()
    .toUpperCase()
    .split(/[,\s]+/)
    .filter(Boolean);
  const benefits = { customerId, codes, expectedTotal: quote?.total };
  const total = quote?.total ?? order.total;
  const blocked = busy || loading || !!(codes.length && !quote);
  async function preview() {
    wait(true);
    try {
      show(
        await api("promotions/validate", "POST", {
          orderId: order.id,
          version: order.version,
          customerId,
          codes,
        }),
      );
    } catch (e) {
      message.error(e.message);
      show();
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <div className="tools">
        <Select
          style={{ width: "100%" }}
          allowClear
          showSearch
          placeholder="Tìm thành viên theo tên, mã hoặc điện thoại"
          aria-label="Thành viên"
          filterOption={false}
          onSearch={find}
          disabled={loading || busy}
          onChange={(v) => {
            pick(v);
            show();
          }}
          loading={customers.isFetching}
          notFoundContent={
            customers.error?.message ??
            (q.length < 2 ? "Nhập ít nhất hai ký tự" : "Không tìm thấy khách")
          }
          options={customers.data?.map((c) => ({
            value: c.id,
            label: [c.name, c.phone, c.tier].filter(Boolean).join(" · "),
          }))}
        />
        <Input.Search
          placeholder="Mã ưu đãi, cách nhau bằng dấu phẩy"
          enterButton="Áp dụng"
          value={input}
          loading={loading}
          disabled={busy || loading}
          allowClear
          onChange={(e) => {
            type(e.target.value);
            show();
          }}
          onSearch={preview}
        />
      </div>
      {quote && (
        <Alert
          type="success"
          message={
            "Giảm " + currency(quote.discount) + " · Còn thu " + currency(total)
          }
          description={quote.discounts
            .map((d) => d.code + " " + currency(d.discount))
            .join(", ")}
        />
      )}
      <div className="tools">
        <Button
          type="primary"
          disabled={blocked}
          loading={busy}
          onClick={() =>
            send(path + "/split", {
              version: order.version,
              ...benefits,
              amounts: [total],
            })
          }
        >
          Lập bill
        </Button>
        <Button disabled={blocked} onClick={() => set(true)}>
          Chia bill
        </Button>
      </div>
      {split && (
        <Split
          order={{ ...order, total }}
          benefits={benefits}
          send={send}
          busy={busy}
          close={() => set(false)}
        />
      )}
    </>
  );
}
