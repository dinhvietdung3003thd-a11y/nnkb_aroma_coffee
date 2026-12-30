import { useState } from "react";
import {
  Button,
  Checkbox,
  Drawer,
  Form,
  Input,
  InputNumber,
  Select,
  Tabs,
  Alert,
} from "antd";
import { Grid, Editor, field, select } from "./Inventory";
import { currency, useData, useWrite } from "./shared";
import "./people.css";

const number = (min = 0) => (
  <InputNumber min={min} precision={0} style={{ width: "100%" }} />
);
const date = (v) =>
  v
    ? new Date(v).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })
    : "—";
const local = (v) =>
  v
    ? new Date(Date.parse(v) + 7 * 3600000).toISOString().slice(0, 16)
    : undefined;
const utc = (v) => new Date(v + "+07:00").toISOString();
const flag = (name, text) => (
  <Form.Item name={name} valuePropName="checked">
    <Checkbox>{text}</Checkbox>
  </Form.Item>
);
const revision = (r) => (r.id ? { version: r.version } : {});
function Sheet({
  path,
  row,
  close,
  children,
  initial,
  convert = (v) => v,
  title,
}) {
  return (
    <Editor
      title={title}
      path={path + (row.id ? "/" + row.id : "")}
      initial={{ ...row, ...initial }}
      method={row.id ? "PATCH" : "POST"}
      convert={(v) => ({ ...convert(v), ...revision(row) })}
      close={close}
    >
      {children}
    </Editor>
  );
}
function Profile({ id, can, close }) {
  const path = "customers/" + id;
  const { data: r, error } = useData(path);
  const points = useData(path + "/loyalty"),
    orders = useData(path + "/orders");
  const [adjust, toggle] = useState(false);
  return (
    <Drawer open title="Hồ sơ thành viên" onClose={close} width={500}>
      {error && <Alert type="error" message={error.message} />}
      {r && (
        <>
          <div className="aroma-pass">
            <div>
              <strong>{r.name}</strong>
              {r.tier} · {r.phone || "Chưa có số điện thoại"}
            </div>
            <div>
              <b>{r.points}</b> điểm
            </div>
            <span>Đã chi {currency(r.spend)}</span>
          </div>
          <p>
            {r.consent ? "Đã đồng ý nhận ưu đãi" : "Chưa đăng ký nhận ưu đãi"}
          </p>
          {can("loyalty.manage") && (
            <Button onClick={() => toggle(true)}>Điều chỉnh điểm</Button>
          )}
          {adjust && (
            <Editor
              title="Điều chỉnh điểm"
              path={path + "/loyalty-adjustments"}
              close={() => toggle(false)}
            >
              {field(
                "delta",
                "Số điểm cộng hoặc trừ",
                <InputNumber precision={0} />,
              )}
              {field("reason", "Lý do")}
            </Editor>
          )}
          <Tabs
            items={[
              {
                key: "ledger",
                label: "Sổ điểm",
                children: (
                  <Grid
                    filterable={false}
                    emptyText="Điểm sẽ hiển thị sau đơn đầu tiên đã thanh toán và hoàn tất."
                    state={{ data: points.data?.ledger, error: points.error }}
                    columns={[
                      ["createdAt", "Ngày", date],
                      ["type", "Loại"],
                      ["delta", "Điểm"],
                    ]}
                  />
                ),
              },
              {
                key: "orders",
                label: "Đơn hàng",
                children: (
                  <Grid
                    filterable={false}
                    emptyText="Chưa có đơn hàng gắn với thành viên này."
                    state={orders}
                    columns={[
                      ["code", "Mã đơn"],
                      ["createdAt", "Ngày", date],
                      ["status", "Trạng thái"],
                      ["total", "Tổng", currency],
                    ]}
                  />
                ),
              },
            ]}
          />
        </>
      )}
    </Drawer>
  );
}
function Members({ can }) {
  const [row, edit] = useState(),
    [id, view] = useState(new URLSearchParams(location.search).get("customer")),
    [q, find] = useState("");
  const state = useData("customers?q=" + encodeURIComponent(q));
  return (
    <>
      <div className="roster">
        <Input.Search
          allowClear
          placeholder="Tên, mã hoặc số điện thoại"
          enterButton="Tra khách"
          onSearch={find}
        />
        {can("customer.manage") && (
          <Button type="primary" onClick={() => edit({})}>
            Thêm khách
          </Button>
        )}
      </div>
      <Grid
        state={state}
        filterable={false}
        columns={[
          [
            "name",
            "Khách hàng",
            (v, r) => (
              <Button type="link" onClick={() => view(r.id)}>
                {v}
              </Button>
            ),
          ],
          ["phone", "Điện thoại"],
          ["tier", "Hạng"],
          ["points", "Điểm"],
          ["spend", "Chi tiêu", currency],
          ["code", "Mã"],
        ]}
        actions={
          can("customer.manage")
            ? (r) => <Button onClick={() => edit(r)}>Sửa</Button>
            : null
        }
      />
      {id && <Profile key={id} id={id} can={can} close={() => view(null)} />}
      {row && (
        <Sheet
          path="customers"
          row={row}
          title={row.id ? "Sửa hồ sơ" : "Thêm khách"}
          initial={{ consent: !!row.consent, phone: undefined }}
          convert={(v) => ({ ...v, birthday: v.birthday || undefined })}
          close={() => edit()}
        >
          {field("name", "Tên khách")}
          {field(
            "phone",
            "Điện thoại",
            <Input placeholder={row.phone || "Số di động"} />,
            false,
          )}
          {field("birthday", "Ngày sinh", <Input type="date" />, false)}
          {flag("consent", "Khách đồng ý nhận ưu đãi")}
        </Sheet>
      )}
    </>
  );
}
function Tiers({ can }) {
  const path = "loyalty/tiers",
    state = useData(path),
    [row, edit] = useState();
  return (
    <>
      {can("loyalty.manage") && (
        <Button onClick={() => edit({})}>Thêm hạng</Button>
      )}
      <Grid
        state={state}
        columns={[
          ["code", "Hạng"],
          ["minSpend", "Chi tiêu từ", currency],
          ["benefit", "Giá trị mỗi điểm", (v) => currency(v.vndPerPoint)],
        ]}
        actions={
          can("loyalty.manage")
            ? (r) => <Button onClick={() => edit(r)}>Sửa</Button>
            : null
        }
      />
      {row && (
        <Sheet
          path={path}
          row={row}
          initial={{
            minSpend: Number(row.minSpend || 0),
            vndPerPoint: row.benefit?.vndPerPoint,
          }}
          title="Hạng thành viên"
          close={() => edit()}
        >
          {field("code", "Tên hạng")}
          {field("minSpend", "Chi tiêu từ", number())}
          {field("vndPerPoint", "Số đồng cho mỗi điểm", number(1))}
        </Sheet>
      )}
    </>
  );
}
const types = {
  FIXED: "Giảm tiền",
  PERCENT: "Giảm theo %",
  HAPPY_HOUR: "Giờ vàng",
  COMBO: "Combo",
  BUY_X_GET_Y: "Mua X tặng Y",
};
function Promotion({ row, close }) {
  const [q, find] = useState(""),
    products = useData("products?limit=50&q=" + encodeURIComponent(q)),
    tiers = useData("loyalty/tiers");
  const choose = (
    <Select
      mode="multiple"
      showSearch
      filterOption={false}
      onSearch={find}
      options={products.data?.map((p) => ({
        label: p.code + " · " + p.productName,
        value: p.productId,
      }))}
    />
  );
  return (
    <Sheet
      row={row}
      close={close}
      path="promotions"
      title="Thiết lập ưu đãi"
      initial={{
        type: row.type || "FIXED",
        status: row.status || "INACTIVE",
        value: row.value ? Number(row.value) : undefined,
        startsAt: local(row.startsAt),
        endsAt: local(row.endsAt),
      }}
      convert={(v) => ({
        ...v,
        startsAt: utc(v.startsAt),
        endsAt: utc(v.endsAt),
        rules: Object.fromEntries(
          Object.entries(v.rules).filter(([, x]) => x != null && x !== ""),
        ),
      })}
    >
      {field("code", "Mã ưu đãi")}
      {field("status", "Trạng thái", select(["ACTIVE", "INACTIVE"]))}
      {field(
        "type",
        "Cách tính",
        <Select
          options={Object.entries(types).map(([value, label]) => ({
            value,
            label,
          }))}
        />,
      )}
      <Form.Item noStyle shouldUpdate>
        {({ getFieldValue }) => {
          const type = getFieldValue("type");
          return (
            <>
              {field(
                "value",
                ["COMBO", "FIXED"].includes(type)
                  ? "Mức giảm (đồng)"
                  : "Mức giảm (%)",
                number(1),
              )}
              {type === "BUY_X_GET_Y" && (
                <>
                  {field(["rules", "buy"], "Mua", number(1))}
                  {field(["rules", "get"], "Tặng", number(1))}
                </>
              )}
              {type === "HAPPY_HOUR" && (
                <>
                  {field(["rules", "from"], "Từ giờ", <Input type="time" />)}
                  {field(["rules", "to"], "Đến giờ", <Input type="time" />)}
                </>
              )}
            </>
          );
        }}
      </Form.Item>
      {field(
        "startsAt",
        "Bắt đầu (giờ Việt Nam)",
        <Input type="datetime-local" />,
      )}
      {field(
        "endsAt",
        "Kết thúc (giờ Việt Nam)",
        <Input type="datetime-local" />,
      )}
      {field("maxUsage", "Tổng lượt", number(1))}
      {field(["rules", "products"], "Áp dụng cho món", choose, false)}
      {field(["rules", "exclude"], "Loại trừ món", choose, false)}
      {field(
        ["rules", "tierIds"],
        "Hạng áp dụng",
        <Select
          mode="multiple"
          options={tiers.data?.map((t) => ({ value: t.id, label: t.code }))}
        />,
        false,
      )}
      {Object.entries({
        minSpend: "Đơn tối thiểu",
        cap: "Giảm tối đa",
        perCustomer: "Lượt mỗi khách",
        priority: "Ưu tiên",
      }).map(([k, label]) =>
        field(
          ["rules", k],
          label,
          number(["cap", "perCustomer"].includes(k) ? 1 : 0),
          false,
        ),
      )}
      {flag(["rules", "membersOnly"], "Chỉ thành viên")}
      {flag(["rules", "stackable"], "Cho phép dùng chung mã khác")}
    </Sheet>
  );
}
function Offers() {
  const state = useData("promotions"),
    [row, edit] = useState();
  return (
    <>
      <Button type="primary" onClick={() => edit({})}>
        Tạo ưu đãi
      </Button>
      <Grid
        state={state}
        columns={[
          ["code", "Mã"],
          ["type", "Loại", (x) => types[x]],
          [
            "value",
            "Mức giảm",
            (x, r) =>
              ["COMBO", "FIXED"].includes(r.type) ? currency(x) : x + "%",
          ],
          ["startsAt", "Bắt đầu", date],
          ["endsAt", "Kết thúc", date],
          ["maxUsage", "Lượt tối đa"],
          ["status", "Trạng thái"],
        ]}
        actions={(r) => <Button onClick={() => edit(r)}>Sửa</Button>}
      />
      {row && <Promotion row={row} close={() => edit()} />}
    </>
  );
}
function Staff() {
  const path = "employees",
    state = useData(path),
    [row, edit] = useState(),
    accounts = useData("employees/accounts", !!row);
  return (
    <>
      <Button type="primary" onClick={() => edit({ status: "ACTIVE" })}>
        Thêm nhân viên
      </Button>
      <Grid
        state={state}
        columns={[
          ["code", "Mã"],
          ["name", "Họ tên"],
          ["position", "Vị trí"],
          ["status", "Trạng thái"],
        ]}
        actions={(r) => <Button onClick={() => edit(r)}>Sửa</Button>}
      />
      {row && (
        <Sheet
          title="Hồ sơ nhân viên"
          path={path}
          row={row}
          close={() => edit()}
        >
          {field(
            "userId",
            "Tài khoản",
            <Select
              disabled={!!row.id}
              options={accounts.data?.map((x) => ({
                value: x.id,
                label: x.name + " #" + x.id,
              }))}
            />,
          )}
          {field("code", "Mã nhân viên")}
          {field("name", "Họ tên")}
          {field("position", "Vị trí")}
          {field("status", "Trạng thái", select(["ACTIVE", "INACTIVE"]))}
        </Sheet>
      )}
    </>
  );
}
function Schedule({ user, can }) {
  const path = "work-schedules",
    state = useData(path),
    [open, toggle] = useState(false),
    employees = useData("employees", open);
  const { send, busy } = useWrite();
  return (
    <>
      {can("employee.manage") && (
        <Button type="primary" onClick={() => toggle(true)}>
          Phân ca
        </Button>
      )}
      <Grid
        state={state}
        columns={[
          ["name", "Nhân viên"],
          ["startsAt", "Bắt đầu", date],
          ["endsAt", "Kết thúc", date],
          ["clockIn", "Đã đến", date],
          ["clockOut", "Đã về", date],
        ]}
        actions={(r) =>
          r.userId === user.id &&
          !r.clockOut && (
            <Button
              loading={busy}
              onClick={() =>
                send(
                  path + "/" + r.id + (r.clockIn ? "/out" : "/in"),
                  revision(r),
                )
              }
            >
              {r.clockIn ? "Chấm ra" : "Chấm vào"}
            </Button>
          )
        }
      />
      {open && (
        <Editor
          title="Phân ca theo giờ Việt Nam"
          path={path}
          close={() => toggle(false)}
          convert={(v) => ({
            ...v,
            startsAt: utc(v.startsAt),
            endsAt: utc(v.endsAt),
          })}
        >
          {field(
            "employeeId",
            "Nhân viên",
            select(employees.data?.filter((x) => x.status === "ACTIVE") ?? []),
          )}
          {field("startsAt", "Bắt đầu", <Input type="datetime-local" />)}
          {field("endsAt", "Kết thúc", <Input type="datetime-local" />)}
        </Editor>
      )}
    </>
  );
}
const cash = (v) => (v == null ? "—" : currency(v));
function Register({ user, can }) {
  const state = useData("shifts/history"),
    current = useData("shifts");
  const [op, set] = useState();
  const active = current.data?.[0],
    row = state.data?.find((x) => x.id === active?.id);
  const action = (title, endpoint, shift) => (
    <Button onClick={() => set({ title, endpoint, shift })}>{title}</Button>
  );
  return (
    <>
      {current.error && <Alert type="error" message={current.error.message} />}
      <div className="tools">
        {current.data && !active && action("Mở ca", "open")}
        {row && (
          <>
            <strong>Ca #{row.id}</strong>
            {action("Thu hoặc chi", "cash-movements", row)}
            {can("shift.close") && action("Chốt ca", "close", row)}
          </>
        )}
      </div>
      <Grid
        state={state}
        columns={[
          ["employee", "Thu ngân"],
          ["startsAt", "Mở lúc", date],
          ["endsAt", "Chốt lúc", date],
          ["openingCash", "Đầu ca", cash],
          ["expected", "Dự kiến", cash],
          ["countedCash", "Đã đếm", cash],
          ["variance", "Chênh lệch", cash],
          ["status", "Trạng thái"],
        ]}
        actions={(r) =>
          can("shift.reconcile") &&
          r.status === "CLOSED" &&
          r.userId !== user.id &&
          action("Duyệt", "review", r)
        }
      />
      {op && (
        <Editor
          title={op.title}
          path={"shifts/" + (op.shift ? op.shift.id + "/" : "") + op.endpoint}
          close={() => set()}
          convert={(v) => ({ ...v, version: op.shift?.version })}
        >
          {op.endpoint === "open" ? (
            field("openingCash", "Tiền đầu ca", number())
          ) : (
            <>
              {op.endpoint === "cash-movements" && (
                <>
                  {field(
                    "type",
                    "Loại",
                    <Select
                      options={[
                        { value: "IN", label: "Thu vào" },
                        { value: "OUT", label: "Chi ra" },
                      ]}
                    />,
                  )}
                  {field("amount", "Số tiền", number(1))}
                </>
              )}
              {op.endpoint === "close" && (
                <>
                  <Alert
                    type="warning"
                    message="Kiểm đếm trước khi lưu. Ca đã chốt sẽ bị khóa."
                  />
                  {field("countedCash", "Tiền mặt thực đếm", number())}
                </>
              )}
              {op.endpoint === "review" && (
                <p>
                  Ca #{op.shift.id} chênh lệch {cash(op.shift.variance)}
                </p>
              )}
              {field(
                "reason",
                "Lý do và ghi chú",
                <Input.TextArea minLength={3} maxLength={500} />,
              )}
            </>
          )}
        </Editor>
      )}
    </>
  );
}

function Inbox({ booking }) {
  const path = booking ? "reservations" : "contacts",
    state = useData(path);
  const { send, busy } = useWrite();
  const [selected, show] = useState();
  const detail = useData("reservations/" + selected, booking && !!selected);
  const label = {
    PENDING: "Chờ duyệt",
    CONFIRMED: "Đã xác nhận",
    ARRIVED: "Đã đến",
    CANCELLED: "Đã hủy",
    EXPIRED: "Hết hạn",
    NO_SHOW: "Không đến",
    NEW: "Mới",
    IN_PROGRESS: "Đang xử lý",
    RESOLVED: "Đã phản hồi",
    SPAM: "Thư rác",
  };
  return (
    <>
      <Grid
        state={state}
        columns={[
          ...(booking
            ? [
                ["guestName", "Khách"],
                ["tableCode", "Bàn"],
                ["partySize", "Số khách"],
                ["startAt", "Giờ đến", date],
                ["endAt", "Giờ về", date],
              ]
            : [
                ["name", "Khách"],
                ["createdAt", "Ngày gửi", date],
              ]),
          ["status", "Trạng thái", (x) => label[x]],
        ]}
        actions={(r) => <Button onClick={() => show(r.id)}>Xem</Button>}
      />
      {selected && (
        <Drawer
          open
          title={booking ? "Yêu cầu đặt bàn" : "Liên hệ"}
          onClose={() => show()}
        >
          {state.data
            ?.filter((x) => x.id === selected)
            .map((r) => (
              <div key={r.id}>
                <strong>{r.guestName ?? r.name}</strong>
                <p>{booking ? detail.data?.phone : r.emailOrPhone}</p>
                <p style={{ overflowWrap: "anywhere" }}>{r.body}</p>
                <div className="tools">
                  {(booking
                    ? r.status === "PENDING"
                      ? ["CONFIRMED"]
                      : r.status === "CONFIRMED"
                        ? ["ARRIVED"]
                        : []
                    : ["IN_PROGRESS", "RESOLVED", "SPAM"]
                  ).map((status) => (
                    <Button
                      key={status}
                      loading={busy}
                      onClick={() =>
                        send(
                          path + "/" + r.id,
                          { version: r.version, status },
                          "PATCH",
                          () => show(),
                        )
                      }
                    >
                      {label[status]}
                    </Button>
                  ))}
                </div>
                {booking && ["CONFIRMED", "PENDING"].includes(r.status) && (
                  <Form
                    layout="vertical"
                    onFinish={(v) =>
                      send(
                        path + "/" + r.id + "/cancel",
                        { version: r.version, ...v },
                        "POST",
                        () => show(),
                      )
                    }
                  >
                    {field("reason", "Lý do hủy")}
                    <Button danger loading={busy} htmlType="submit">
                      Hủy đặt bàn
                    </Button>
                  </Form>
                )}
              </div>
            ))}
        </Drawer>
      )}
    </>
  );
}

export default function People({ user }) {
  const can = (p) => user.permissions.includes(p);
  const items = [
    ["customer.read", "Khách hàng", <Members can={can} />],
    ["customer.read", "Hạng thành viên", <Tiers can={can} />],
    ["promotion.manage", "Khuyến mãi", <Offers />],
    ["employee.manage", "Nhân viên", <Staff />],
    ["auth.self", "Lịch làm", <Schedule user={user} can={can} />],
    ["shift.open", "Quỹ tiền mặt", <Register user={user} can={can} />],
    ["reservation.manage", "Đặt bàn", <Inbox booking />],
    ["reservation.manage", "Liên hệ", <Inbox />],
  ];
  return (
    <div className="counter">
      <Tabs
        defaultActiveKey={
          new URLSearchParams(location.search).get("tab") ?? undefined
        }
        items={items
          .filter(([p]) => can(p))
          .map(([, label, children]) => ({ key: label, label, children }))}
      />
    </div>
  );
}
