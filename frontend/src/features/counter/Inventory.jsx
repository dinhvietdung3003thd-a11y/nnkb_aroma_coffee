import { useState } from "react";
import {
  Button,
  Form,
  Input,
  Modal,
  Select,
  Spin,
  Alert,
  Tag,
  Tabs,
  Popconfirm,
  Table,
} from "antd";
import { currency, useWrite, useData } from "./shared";
import "./counter.css";
const fmt = (v) =>
  v == null ? "—" : String(v).replace(/\.0+$|(?<=\.\d*?)0+$/, "");
const options = (rows) =>
  rows.map((x) =>
    typeof x === "string"
      ? { value: x, label: x }
      : { value: x.id, label: x.name },
  );
const select = (rows) => (
  <Select showSearch optionFilterProp="label" options={options(rows)} />
);
const field = (name, label, node = <Input />, required = true) => (
  <Form.Item
    key={String(name)}
    name={name}
    label={label}
    rules={[{ required, message: "Nhập " + label.toLowerCase() }]}
  >
    {node}
  </Form.Item>
);
function Lines({ name = "lines", fields, optional = false }) {
  return (
    <Form.List name={name} initialValue={optional ? [] : [{}]}>
      {(list, { add, remove }) => (
        <>
          {list.map(({ key, name: i }) => (
            <div className="line" key={key}>
              {fields.map(([key, label, node, required]) =>
                field([i, key], label, node, required),
              )}
              <Button
                type="link"
                danger
                disabled={!optional && list.length === 1}
                onClick={() => remove(i)}
              >
                Bỏ dòng
              </Button>
            </div>
          ))}
          <Button onClick={() => add()}>+ Thêm dòng</Button>
        </>
      )}
    </Form.List>
  );
}
function Editor({
  title,
  close,
  path,
  initial,
  method,
  convert = (v) => v,
  children,
}) {
  const { send, busy } = useWrite();
  return (
    <Modal title={title} open footer={null} onCancel={close}>
      <Form
        layout="vertical"
        initialValues={initial}
        onFinish={(values) =>
          send(path, convert(values), method ?? "POST", close)
        }
      >
        {children}
        <div className="tools">
          <Button htmlType="submit" type="primary" loading={busy}>
            Lưu
          </Button>
        </div>
      </Form>
    </Modal>
  );
}
function Grid({
  state,
  columns,
  actions,
  filterable = true,
  emptyText = "Chưa có dữ liệu",
}) {
  const [term, filter] = useState(
    new URLSearchParams(location.search).get("q") ?? "",
  );
  if (state.error) return <Alert type="error" message={state.error.message} />;
  if (!state.data) return <Spin />;
  const rows = !filterable
    ? state.data
    : state.data.filter((r) =>
        Object.values(r)
          .join(" ")
          .toLocaleLowerCase("vi")
          .includes(term.toLocaleLowerCase("vi")),
      );
  return (
    <>
      {filterable && (
        <div className="tools">
          <Input
            value={term}
            placeholder="Lọc trong danh sách"
            allowClear
            onChange={(e) => filter(e.target.value)}
          />
          <Tag>{rows.length} dòng</Tag>
        </div>
      )}
      <Table
        locale={{ emptyText }}
        rowKey="id"
        size="middle"
        dataSource={rows}
        pagination={{ pageSize: 10, showSizeChanger: false }}
        scroll={{ x: "max-content" }}
        columns={[
          ...columns.map(([key, title, render]) => ({
            key,
            title,
            dataIndex: key,
            render,
          })),
          ...(actions
            ? [
                {
                  key: "action",
                  title: "Thao tác",
                  render: (_, row) => actions(row),
                },
              ]
            : []),
        ]}
      />
    </>
  );
}
function Masters({ kind }) {
  const state = useData(kind);
  const [edit, pick] = useState();
  const ing = kind === "ingredients",
    title = ing ? "nguyên liệu" : "nhà cung cấp";
  const links = useData(kind + "/" + edit?.id, !!edit?.links),
    ingredients = useData("ingredients", !ing);
  const { send } = useWrite();
  const close = () => pick();
  const path = kind + (edit?.id ? "/" + edit.id : "");
  return (
    <>
      <Button type="primary" onClick={() => pick({})}>
        Thêm {title}
      </Button>
      <Grid
        state={state}
        columns={[
          ["code", "Mã"],
          ["name", "Tên"],
          ...(ing
            ? [
                ["baseUnit", "Đơn vị"],
                ["minStock", "Tối thiểu", fmt],
              ]
            : [
                ["phone", "Điện thoại"],
                ["address", "Địa chỉ"],
              ]),
          ["status", "Trạng thái"],
        ]}
        actions={(row) => (
          <>
            <Button onClick={() => pick(row)}>Sửa</Button>
            <Button onClick={() => pick({ ...row, links: true })}>
              {ing ? "Quy đổi" : "Nguyên liệu"}
            </Button>
            {row.status === "ACTIVE" && (
              <Popconfirm
                title="Ngừng sử dụng?"
                onConfirm={() =>
                  send(kind + "/" + row.id, { version: row.version }, "DELETE")
                }
              >
                <Button danger>Ngừng</Button>
              </Popconfirm>
            )}
          </>
        )}
      />
      {edit && !edit.links && (
        <Editor
          title={title}
          path={path}
          method={edit.id ? "PATCH" : "POST"}
          close={close}
          initial={{ minStock: "0", status: "ACTIVE", ...edit }}
          convert={(v) => ({
            ...v,
            ...(edit.id ? { version: edit.version } : {}),
          })}
        >
          {field("code", "Mã")}
          {field("name", "Tên")}
          {field("status", "Trạng thái", select(["ACTIVE", "INACTIVE"]))}
          {ing ? (
            <>
              {field(
                "baseUnit",
                "Đơn vị gốc",
                <Select
                  disabled={!!edit.id}
                  options={options(["g", "ml", "pcs"])}
                />,
              )}
              {field("minStock", "Tồn tối thiểu")}
              {field("allergens", "Dị ứng", <Select mode="tags" />, false)}
            </>
          ) : (
            <>
              {field("phone", "Điện thoại", undefined, false)}
              {field("address", "Địa chỉ", undefined, false)}
            </>
          )}
        </Editor>
      )}
      {edit?.links && links.data && (
        <Editor
          title={edit.name}
          close={close}
          path={path + (ing ? "/conversions" : "/ingredients")}
          method="PUT"
          initial={{
            items: links.data.items.map(
              ({ fromUnit, factor, dimension, ingredientId, sku }) =>
                ing ? { fromUnit, factor, dimension } : { ingredientId, sku },
            ),
          }}
          convert={(v) => ({ ...v, version: links.data.version })}
        >
          <Lines
            name="items"
            optional
            fields={
              ing
                ? [
                    ["fromUnit", "Đơn vị nhập"],
                    ["factor", "Hệ số sang " + edit.baseUnit],
                    [
                      "dimension",
                      "Nhóm đơn vị",
                      select(["MASS", "VOLUME", "COUNT"]),
                    ],
                  ]
                : [
                    [
                      "ingredientId",
                      "Nguyên liệu",
                      select(ingredients.data ?? []),
                    ],
                    ["sku", "Mã nhà cung cấp"],
                  ]
            }
          />
        </Editor>
      )}
    </>
  );
}
function Recipes({ balances }) {
  const targets = useData("inventory/targets");
  const [target, choose] = useState(),
    [edit, pick] = useState(false);
  const path = target + "/recipes",
    state = useData(path, !!target);
  const { send } = useWrite();
  const ingredients = useData("ingredients");
  const allowed = new Set(ingredients.data?.map((r) => r.stockItemId));
  return (
    <>
      <div className="tools">
        <Select
          placeholder="Chọn size hoặc topping"
          showSearch
          optionFilterProp="label"
          style={{ width: 300, maxWidth: "100%" }}
          options={targets.data?.map((r) => ({
            label: r.name + " · " + r.code,
            value: r.kind + "/" + r.id,
          }))}
          onChange={choose}
        />
        <Button disabled={!target} onClick={() => pick(true)}>
          Tạo phiên bản
        </Button>
      </div>
      {state.data?.map((r) => (
        <div className="ticket" key={r.id}>
          <div className="tools">
            <b>Phiên bản {r.revision}</b>
            <Tag>{r.status}</Tag>Giá vốn ước tính {currency(r.cost)}
            {r.status === "DRAFT" && (
              <Popconfirm
                title="Thay công thức đang dùng?"
                onConfirm={() =>
                  send("recipes/" + r.id + "/activate", { version: r.version })
                }
              >
                <Button>Kích hoạt</Button>
              </Popconfirm>
            )}
          </div>
          {r.lines.map((l) => (
            <div key={l.stockItemId}>
              {l.name} · {fmt(l.amount)} {l.unit} · hao hụt {fmt(l.waste)}
            </div>
          ))}
        </div>
      ))}
      {edit && (
        <Editor
          title="Định lượng một phần"
          close={() => pick(false)}
          path={path}
        >
          <Lines
            fields={[
              [
                "stockItemId",
                "Nguyên liệu",
                select(
                  balances
                    .filter((b) => allowed.has(b.id))
                    .map((b) => ({ ...b, name: b.name + " · " + b.unit })),
                ),
              ],
              ["amount", "Định lượng"],
              ["unit", "Đơn vị quy đổi nếu khác", undefined, false],
              ["waste", "Hệ số hao hụt từ 0 đến 1", undefined, false],
            ]}
          />
        </Editor>
      )}
    </>
  );
}
const expiry = (s) =>
  s ? new Date(s + "T23:59:59+07:00").toISOString() : undefined;
function Stock({ state, balances, mode }) {
  const [edit, pick] = useState(),
    [pages, set] = useState([]);
  const lots = useData("inventory/lots"),
    docs = useData("stocktakes", mode === "count");
  const ledger = useData(
    "inventory/transactions" + (pages.length ? "?before=" + pages.at(-1) : ""),
    mode === "ledger",
  );
  const alerts = useData("inventory/alerts", mode === "balance");
  const warnings = useData("inventory/reconcile", mode === "balance");
  const { send } = useWrite();
  const find = (id) => balances.find((b) => b.id === id);
  const name = (id) => find(id)?.name;
  if (mode === "ledger")
    return (
      <>
        <Grid
          state={ledger}
          columns={[
            ["id", "#"],
            [
              "createdAt",
              "Thời gian",
              (v) => new Date(v).toLocaleString("vi-VN"),
            ],
            ["stockItemId", "Mặt hàng", name],
            ["type", "Nghiệp vụ"],
            ["lotId", "Lô"],
            ["qty", "Tăng giảm", fmt],
            ["held", "Giữ", fmt],
            ["unitCost", "Đơn giá", fmt],
            ["reason", "Lý do"],
          ]}
        />
        <div className="tools">
          <Button
            disabled={!pages.length}
            onClick={() => set(pages.slice(0, -1))}
          >
            Mới hơn
          </Button>
          <Button
            disabled={ledger.data?.length !== 100}
            onClick={() => set([...pages, ledger.data.at(-1).id])}
          >
            Cũ hơn
          </Button>
        </div>
      </>
    );
  return (
    <>
      {!!alerts.data?.length && (
        <Alert
          type="warning"
          message={alerts.data
            .map(
              (a) =>
                (a.type === "EXPIRING"
                  ? "Sắp hết hạn"
                  : a.type === "DRIFT"
                    ? "Lệch sổ"
                    : "Sắp hết hàng") +
                " · " +
                name(a.id),
            )
            .join(" / ")}
        />
      )}
      {!!warnings.data?.length && (
        <Alert
          type="error"
          message={
            "Lệch sổ tại mã kho " +
            warnings.data.map((w) => w.stockItemId).join(", ")
          }
        />
      )}
      {mode === "balance" ? (
        <Grid
          state={state}
          columns={[
            ["name", "Mặt hàng"],
            ["unit", "Đơn vị"],
            ["onHand", "Tồn", fmt],
            ["reserved", "Đang giữ", fmt],
            [
              "available",
              "Khả dụng",
              (v, r) => (
                <Tag color={Number(v) <= Number(r.minStock) ? "red" : "green"}>
                  {fmt(v)}
                </Tag>
              ),
            ],
            ["averageCost", "Giá vốn", fmt],
          ]}
          actions={(r) => (
            <Button onClick={() => pick({ stockItemId: r.id, op: "receipts" })}>
              Nhập kho
            </Button>
          )}
        />
      ) : mode === "count" ? (
        <>
          <Button onClick={() => pick({ op: "stocktakes" })}>
            Tạo kiểm kê
          </Button>
          <Grid
            state={docs}
            columns={[
              ["code", "Mã"],
              ["reason", "Lý do"],
              ["status", "Trạng thái"],
            ]}
            actions={(r) =>
              r.status === "DRAFT" && (
                <Popconfirm
                  title="Cập nhật tồn theo số đếm?"
                  onConfirm={() =>
                    send("stocktakes/" + r.id + "/confirm", {
                      version: r.version,
                    })
                  }
                >
                  <Button>Xác nhận</Button>
                </Popconfirm>
              )
            }
          />
        </>
      ) : (
        <Grid
          state={lots}
          columns={[
            ["lotCode", "Lô"],
            ["stockItemId", "Mặt hàng", name],
            [
              "expiresAt",
              "Hạn dùng",
              (v) =>
                v ? (
                  <Tag
                    color={
                      new Date(v) - Date.now() < 604800000 ? "orange" : "green"
                    }
                  >
                    {new Date(v).toLocaleDateString("vi-VN")}
                  </Tag>
                ) : (
                  "—"
                ),
            ],
            ["onHand", "Tồn", fmt],
            ["reserved", "Giữ", fmt],
          ]}
          actions={(r) => (
            <>
              {[
                ["issues", "Xuất"],
                ["waste", "Hao hụt"],
                ["adjustments", "Điều chỉnh"],
              ].map(([op, label]) => (
                <Button key={op} onClick={() => pick({ ...r, op })}>
                  {label}
                </Button>
              ))}
            </>
          )}
        />
      )}
      {edit && (
        <Editor
          title={name(edit.stockItemId) ?? "Kiểm kê"}
          path={
            edit.op === "stocktakes"
              ? "stocktakes"
              : "inventory/" + (edit.op === "waste" ? "issues" : edit.op)
          }
          close={() => pick()}
          convert={(v) =>
            edit.op === "stocktakes"
              ? {
                  ...v,
                  lines: v.lines.map((l) => ({
                    ...l,
                    version: lots.data.find((r) => r.id === l.lotId).version,
                  })),
                }
              : {
                  ...v,
                  stockItemId: edit.stockItemId,
                  ...(edit.op === "receipts"
                    ? { expiresAt: expiry(v.expiresAt) }
                    : {
                        version: edit.version,
                        lotId: edit.id,
                        ...(edit.op === "waste" ? { waste: true } : {}),
                      }),
                }
          }
        >
          {edit.op === "stocktakes" ? (
            <Lines
              fields={[
                [
                  "lotId",
                  "Lô",
                  select(
                    (lots.data ?? []).map((l) => ({
                      id: l.id,
                      name: name(l.stockItemId) + " · " + l.lotCode,
                    })),
                  ),
                ],
                ["qty", "Số lượng thực tế"],
              ]}
            />
          ) : (
            field(
              "qty",
              edit.op === "adjustments" ? "Chênh lệch có dấu" : "Số lượng",
            )
          )}
          {edit.op === "receipts" && (
            <>
              {field("unit", "Đơn vị nếu khác đơn vị gốc", undefined, false)}
              {field("unitCost", "Giá mỗi đơn vị nhập")}
              {field("lotCode", "Mã lô")}
              {field("expiresAt", "Hạn dùng", <Input type="date" />, false)}
            </>
          )}
          {field("reason", "Lý do")}
        </Editor>
      )}
    </>
  );
}
function Purchase({ balances }) {
  const suppliers = useData("suppliers"),
    orders = useData("purchase-orders");
  const [selected, selectPO] = useState(),
    [op, pick] = useState();
  const path = "purchase-orders/" + selected;
  const { data: po } = useData(path, !!selected);
  const { send } = useWrite();
  const name = (id) => balances.find((b) => b.id === id)?.name;
  return (
    <>
      <Button type="primary" onClick={() => pick("new")}>
        Lập đơn mua
      </Button>
      <Grid
        state={orders}
        columns={[
          ["code", "Mã đơn", (v) => v.slice(0, 11)],
          [
            "supplierId",
            "Nhà cung cấp",
            (v) => suppliers.data?.find((s) => s.id === v)?.name,
          ],
          ["total", "Giá trị", currency],
          ["status", "Trạng thái"],
        ]}
        actions={(r) => (
          <Button onClick={() => selectPO(r.id)}>Chi tiết</Button>
        )}
      />
      {po && (
        <div className="ticket">
          <b>{po.code}</b>
          {po.lines.map((l) => (
            <div className="line" key={l.id}>
              {name(l.stockItemId)} · Đã nhận {fmt(l.received)} / {fmt(l.qty)} ·{" "}
              {currency(l.unitPrice)}
            </div>
          ))}
          <div className="tools">
            {po.status === "DRAFT" && (
              <>
                <Button onClick={() => pick("edit")}>Sửa</Button>
                <Button
                  onClick={() => send(path + "/order", { version: po.version })}
                >
                  Đặt hàng
                </Button>
              </>
            )}
            {["PARTIAL", "ORDERED"].includes(po.status) && (
              <Button onClick={() => pick("receive")}>Nhận hàng</Button>
            )}
            {["DRAFT", "ORDERED", "PARTIAL"].includes(po.status) && (
              <Button danger onClick={() => pick("cancel")}>
                Hủy đơn mua
              </Button>
            )}
          </div>
          {po.receipts.map((r) => (
            <div key={r.id}>
              {r.code} · {r.status}
              {r.status === "DRAFT" && (
                <Popconfirm
                  title="Ghi nhận vào kho?"
                  onConfirm={() =>
                    send("purchase-receipts/" + r.id + "/confirm", {
                      version: r.version,
                    })
                  }
                >
                  <Button>Xác nhận nhập</Button>
                </Popconfirm>
              )}
            </div>
          ))}
        </div>
      )}
      {op && (
        <Editor
          close={() => pick()}
          title="Đơn mua hàng"
          method={op === "edit" ? "PATCH" : "POST"}
          initial={
            op === "edit"
              ? {
                  supplierId: po.supplierId,
                  invoiceRef: po.invoiceRef ?? undefined,
                  dueAt: po.dueAt?.slice(0, 10),
                  lines: po.lines.map(({ stockItemId, qty, unitPrice }) => ({
                    stockItemId,
                    qty,
                    unitPrice,
                  })),
                }
              : undefined
          }
          path={
            op === "new"
              ? "purchase-orders"
              : path +
                (op === "receive"
                  ? "/receipts"
                  : op === "cancel"
                    ? "/cancel"
                    : "")
          }
          convert={(v) => ({
            ...v,
            ...(op === "new" ? {} : { version: po.version }),
            ...(op === "receive"
              ? {
                  lines: v.lines.map((l) => ({
                    ...l,
                    expiresAt: expiry(l.expiresAt),
                  })),
                }
              : op === "cancel"
                ? {}
                : { dueAt: expiry(v.dueAt) }),
          })}
        >
          {op === "cancel" ? (
            field("reason", "Lý do")
          ) : op === "receive" ? (
            <Lines
              fields={[
                [
                  "itemId",
                  "Mặt hàng",
                  select(
                    po.lines.map((l) => ({
                      id: l.id,
                      name: name(l.stockItemId),
                    })),
                  ),
                ],
                ["qty", "Lượng nhận"],
                ["unitPrice", "Đơn giá thực tế"],
                ["lotCode", "Lô"],
                ["expiresAt", "Hạn", <Input type="date" />, false],
              ]}
            />
          ) : (
            <>
              {field(
                "supplierId",
                "Nhà cung cấp",
                select(
                  suppliers.data?.filter((s) => s.status === "ACTIVE") ?? [],
                ),
              )}
              {field("dueAt", "Ngày giao", <Input type="date" />, false)}
              {field("invoiceRef", "Số hóa đơn", undefined, false)}
              <Lines
                fields={[
                  [
                    "stockItemId",
                    "Mặt hàng",
                    select(
                      balances.map((b) => ({
                        ...b,
                        name: b.name + " · " + b.unit,
                      })),
                    ),
                  ],
                  ["qty", "Lượng đặt"],
                  ["unitPrice", "Đơn giá"],
                ]}
              />
            </>
          )}
        </Editor>
      )}
    </>
  );
}
export default function Inventory({ user }) {
  const state = useData("inventory/balances"),
    balances = state.data ?? [];
  return (
    <div className="counter">
      <Tabs
        defaultActiveKey={
          new URLSearchParams(location.search).get("tab") ?? "balance"
        }
        destroyOnHidden
        items={[
          ["balance", "Tồn kho"],
          ["lots", "Lô hàng"],
          ["ledger", "Sổ kho"],
          ["count", "Kiểm kê", "stock.count"],
          ["ingredients", "Nguyên liệu", "ingredient.manage"],
          ["recipes", "Công thức", "recipe.manage"],
          ["suppliers", "Nhà cung cấp", "supplier.manage"],
          ["purchase", "Đơn mua", "purchase.manage"],
        ]
          .filter(
            ([, , permission]) =>
              !permission || user.permissions.includes(permission),
          )
          .map(([key, label]) => ({
            key,
            label,
            children:
              key === "purchase" ? (
                <Purchase balances={balances} />
              ) : key === "recipes" ? (
                <Recipes balances={balances} />
              ) : ["ingredients", "suppliers"].includes(key) ? (
                <Masters kind={key} />
              ) : (
                <Stock mode={key} balances={balances} state={state} />
              ),
          }))}
      />
    </div>
  );
}

export { Grid, Editor, field, select };
