import { useState } from "react";
import {
  Form,
  Input,
  InputNumber,
  Button,
  Alert,
  Tag,
  Select,
  Modal,
  Spin,
} from "antd";
import { Print } from "./Checkout";
import { useData, useWrite, currency } from "./shared";
export function Finance({ kind, user }) {
  const [date, filter] = useState(
      kind === "invoices"
        ? (new URLSearchParams(location.search).get("invoice") ?? "")
        : "",
    ),
    [stack, set] = useState([]),
    [edit, pick] = useState();
  const { send, busy } = useWrite();
  const invoices = kind === "invoices",
    limit = invoices ? 50 : 100;
  const before = stack.at(-1);
  const { data, error } = useData(
    kind +
      "?" +
      new URLSearchParams({
        ...(date ? { [invoices ? "code" : "date"]: date } : {}),
        ...(before ? { before } : {}),
      }),
  );
  const shifts = useData("shifts", user.permissions.includes("shift.open"));
  function submit(form) {
    const { row, op } = edit;
    const path = kind + "/" + row.id + "/" + op;
    const body =
      kind === "payments"
        ? { ...form, billId: row.billId }
        : {
            ...form,
            version: row.version,
            ...(op === "complete-manual"
              ? { shiftId: shifts.data?.[0]?.id }
              : {}),
          };
    send(path, body, "POST", () => pick());
  }
  return (
    <>
      <div className="tools">
        <Input
          aria-label={invoices ? "Tìm mã hóa đơn" : "Ngày giao dịch"}
          value={date}
          placeholder="Mã hóa đơn"
          type={invoices ? "search" : "date"}
          onChange={(e) => {
            filter(e.target.value);
            set([]);
          }}
        />
      </div>
      {error ? (
        <Alert type="error" message={error.message} />
      ) : !data ? (
        <Spin />
      ) : !data.length ? (
        "Chưa có dữ liệu"
      ) : (
        data.map((row) => (
          <div className="ticket" key={row.id}>
            <div className="tools">
              <b>
                #{row.id} · {row.code ?? row.reference ?? row.provider}
              </b>
              <Tag>{row.status}</Tag>
              {row.type && (
                <span>
                  {row.provider} · {row.type}
                </span>
              )}
              {row.billId && <span>Bill #{row.billId}</span>}
              {(row.amount ?? row.total) && (
                <strong>{currency(row.amount ?? row.total)}</strong>
              )}
              {(row.issuedAt || row.occurredAt || row.createdAt) &&
                new Date(
                  row.issuedAt ?? row.occurredAt ?? row.createdAt,
                ).toLocaleString("vi-VN")}
            </div>
            {row.reason}
            {invoices && user.permissions.includes("invoice.print") && (
              <Print id={row.id} />
            )}
            {kind === "payments" &&
              row.type === "CAPTURE" &&
              row.billId &&
              user.permissions.includes("payment.refund") && (
                <Button onClick={() => pick({ row, op: "refunds" })}>
                  Yêu cầu hoàn
                </Button>
              )}
            {kind === "refunds" && row.status === "REQUESTED" && (
              <Button
                disabled={row.requestedBy === user.id}
                onClick={() => pick({ row, op: "approve" })}
              >
                Xét duyệt
              </Button>
            )}
            {kind === "refunds" && row.status === "APPROVED" && (
              <Button onClick={() => pick({ row, op: "complete-manual" })}>
                Ghi nhận đã hoàn
              </Button>
            )}
            {kind === "reconciliation-cases" && (
              <div className="tools">
                <span>
                  Giao dịch #{row.transactionId ?? "—"} · Dự kiến{" "}
                  {row.expected === null ? "—" : currency(row.expected)} · Thực
                  nhận {row.actual === null ? "—" : currency(row.actual)}
                </span>
                {row.status === "OPEN" && (
                  <Button onClick={() => pick({ row, op: "resolve" })}>
                    Xử lý chênh lệch
                  </Button>
                )}
              </div>
            )}
          </div>
        ))
      )}
      <div className="tools">
        <Button disabled={!before} onClick={() => set(stack.slice(0, -1))}>
          Trước
        </Button>
        <Button
          disabled={data?.length !== limit}
          onClick={() => set([...stack, data.at(-1).id])}
        >
          Sau
        </Button>
      </div>
      {edit && (
        <Modal
          open
          footer={null}
          title={"Đối chiếu chứng từ #" + edit.row.id}
          onCancel={() => pick()}
        >
          <Form layout="vertical" onFinish={submit}>
            {edit.op === "refunds" && (
              <Form.Item
                label="Số tiền hoàn"
                name="amountVnd"
                rules={[{ required: true }]}
              >
                <InputNumber
                  min={1}
                  max={Number(edit.row.amount)}
                  precision={0}
                />
              </Form.Item>
            )}
            {edit.op === "approve" && (
              <Form.Item
                label="Quyết định"
                name="reject"
                rules={[{ required: true }]}
              >
                <Select
                  options={[
                    { value: false, label: "Phê duyệt" },
                    { value: true, label: "Từ chối" },
                  ]}
                />
              </Form.Item>
            )}
            {edit.op === "resolve" && (
              <Form.Item
                name="action"
                label="Cách xử lý"
                rules={[{ required: true }]}
              >
                <Select
                  options={
                    edit.row.transactionId
                      ? [
                          {
                            value: "RETURNED",
                            label: "Đã hoàn khoản chưa phân bổ",
                          },
                          ...(edit.row.reason === "LATE_OR_CLOSED"
                            ? [
                                {
                                  value: "APPLY",
                                  label: "Ghi nhận tiền đến trễ đúng bill",
                                },
                              ]
                            : []),
                        ]
                      : [{ value: "RECHECK", label: "Kiểm tra lại với payOS" }]
                  }
                />
              </Form.Item>
            )}
            {["resolve", "complete-manual"].includes(edit.op) && (
              <Form.Item
                label="Mã giao dịch đối chiếu"
                name="reference"
                rules={[{ required: true, min: 4 }]}
              >
                <Input maxLength={120} />
              </Form.Item>
            )}
            <Form.Item
              name={edit.op === "complete-manual" ? "proof" : "reason"}
              label={
                edit.op === "complete-manual"
                  ? "Chứng từ đã hoàn tiền"
                  : "Lý do"
              }
              rules={[{ required: true, min: 5 }]}
            >
              <Input.TextArea maxLength={250} />
            </Form.Item>
            <Button type="primary" loading={busy} htmlType="submit">
              Xác nhận
            </Button>
          </Form>
        </Modal>
      )}
    </>
  );
}
