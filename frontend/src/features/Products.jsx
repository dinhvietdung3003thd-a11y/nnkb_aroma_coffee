import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Button,
  Checkbox,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Upload,
} from "antd";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, useSession } from "../services/auth";
import Options from "./Options";
const labels = {
  code: "Mã",
  productName: "Tên món",
  pathImage: "Ảnh",
  productType: "Danh mục",
  price: "Giá bán",
  quantity: "Số lượng",
  unit: "Đơn vị",
  status: "Trạng thái",
  createDate: "Ngày tạo",
  updateDate: "Cập nhật",
  description: "Mô tả",
  trackingMode: "Theo dõi kho",
  name: "Tên danh mục",
  slug: "Đường dẫn",
  sortOrder: "Thứ tự",
};
const statuses = ["DRAFT", "ACTIVE", "INACTIVE"];
const choices = (values) =>
  values.map((value) => ({
    value,
    label:
      {
        DRAFT: "Bản nháp",
        ACTIVE: "Đang bán",
        INACTIVE: "Ngừng bán",
        RECIPE: "Công thức",
        STOCK: "Tồn thành phẩm",
      }[value] || value,
  }));
const defaults = ["pathImage", "productType", "price", "quantity", "status"];
const optional = [
  "pathImage",
  "productType",
  "price",
  "quantity",
  "unit",
  "status",
  "description",
  "createDate",
  "updateDate",
];
const titles = {
  add: "Thêm sản phẩm",
  edit: "Sửa sản phẩm",
  detail: "Chi tiết sản phẩm",
  category: "Danh mục",
  options: "Biến thể và tùy chọn",
  columns: "Hiển thị cột",
  import: "Nhập sản phẩm",
  export: "Xuất sản phẩm",
  delete: "Xóa sản phẩm",
  duplicate: "Sao chép sản phẩm",
  restore: "Khôi phục sản phẩm",
};
const hotkeys = {
  n: "add",
  s: "save",
  e: "edit",
  d: "delete",
  c: "duplicate",
  f: "search",
  h: "columns",
  i: "import",
  x: "export",
};
const command = () => ({ headers: { "Idempotency-Key": crypto.randomUUID() } });
function Photo({ file }) {
  const photo = useQuery({
    queryKey: ["image", file],
    queryFn: () => api("files/" + file, "GET", undefined, { blob: true }),
    enabled: !!file,
  });
  const [src, set] = useState();
  useEffect(() => {
    if (!photo.data) return;
    const url = URL.createObjectURL(photo.data);
    set(url);
    return () => URL.revokeObjectURL(url);
  }, [photo.data]);
  return src && file ? (
    <img
      loading="lazy"
      width="48"
      height="48"
      style={{ borderRadius: 10, objectFit: "cover" }}
      src={src}
      alt=""
    />
  ) : (
    "—"
  );
}
function download(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
export default function Products() {
  const user = useSession((s) => s.user);
  const can = (p) => user.permissions.includes(p);
  const client = useQueryClient();
  const [params, setParams] = useState({
    page: 1,
    limit: 10,
    q: new URLSearchParams(location.search).get("q") || "",
  });
  const [selected, select] = useState([]);
  const [mode, setMode] = useState("");
  const [row, setRow] = useState(null);
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [image, setImage] = useState(null);
  const [format, setFormat] = useState("xlsx");
  const [scope, setScope] = useState("filtered");
  const [upsert, setUpsert] = useState(false);
  const [columns, setColumns] = useState(defaults);
  const [form] = Form.useForm();
  const search = useRef();
  const key = useRef();
  const products = useQuery({
    queryKey: ["products", params],
    queryFn: () =>
      api("products?" + new URLSearchParams(params), "GET", undefined, {
        full: true,
      }),
  });
  const cats = useQuery({
    queryKey: ["categories"],
    queryFn: async () => {
      const items = [];
      for (let page = 1; ; page++) {
        const batch = await api("categories?limit=100&page=" + page);
        items.push(...batch);
        if (batch.length < 100) return items;
      }
    },
  });
  const pref = useQuery({
    queryKey: ["columns", user.id],
    queryFn: () => api("preferences/product-columns"),
  });
  const categories =
    cats.data?.map((c) => ({ label: c.name, value: c.id })) || [];
  const trash = params.trash === "true";
  function filter(fields) {
    select([]);
    const next = { ...params, page: 1, ...fields };
    for (const k in next) if (next[k] == null || next[k] === "") delete next[k];
    setParams(next);
  }
  function open(action, item = null) {
    setRow(item);
    fail("");
    setMode(action);
    setPreview(null);
    setImage(item?.pathImage);
    setColumns(pref.data ?? defaults);
    key.current = command();
  }
  function close() {
    setMode("");
    fail("");
  }
  async function execute(fn, finish = true) {
    if (busy) return;
    setBusy(true);
    fail("");
    try {
      await fn();
      if (finish) {
        select([]);
        close();
        client.invalidateQueries({ queryKey: ["products"] });
        client.invalidateQueries({ queryKey: ["categories"] });
      }
    } catch (e) {
      fail(e.message);
    } finally {
      setBusy(false);
    }
  }
  const ids = row?.productId ? [row.productId] : selected;
  const actions = {
    add: !trash && can("product.create"),
    edit: !trash && can("product.update") && selected.length === 1,
    delete: !trash && can("product.delete") && selected.length > 0,
    duplicate: !trash && can("product.duplicate") && selected.length > 0,
    columns: true,
    import: can("product.import"),
    export: can("product.export"),
  };
  function trigger(action) {
    if (action === "search") return search.current?.focus();
    if (action === "save" && ["add", "edit", "category"].includes(mode))
      return form.submit();
    if (actions[action])
      open(
        action,
        action === "edit"
          ? products.data.data.find((r) => r.productId === selected[0])
          : null,
      );
  }
  useEffect(() => {
    function shortcut(e) {
      if (
        e.key === "Escape" &&
        mode &&
        !busy &&
        !document.querySelector(".ant-select-open")
      ) {
        close();
        return;
      }
      if (!e.altKey || e.repeat || e.isComposing) return;
      const action = hotkeys[e.key.toLowerCase()];
      if (
        !action ||
        (action !== "save" &&
          (mode || e.target.closest("input,textarea,[contenteditable=true]")))
      )
        return;
      e.preventDefault();
      trigger(action);
    }
    window.addEventListener("keydown", shortcut, true);
    return () => window.removeEventListener("keydown", shortcut, true);
  });
  async function save(data) {
    const category = mode === "category";
    const id = category ? row?.id : row?.productId;
    const payload = {
      ...data,
      ...(id ? { version: row.version } : {}),
      ...(category
        ? {}
        : { pathImage: image ?? null, quantity: String(data.quantity) }),
    };
    await api(
      (category ? "categories" : "products") + (id ? "/" + id : ""),
      id ? "PATCH" : "POST",
      payload,
    );
  }
  async function submit() {
    if (mode === "delete" || mode === "duplicate")
      return api("products/bulk-" + mode, "POST", { ids }, key.current);
    if (mode === "restore")
      return api("products/" + row.productId + "/restore", "POST", {
        version: row.version,
      });
    if (mode === "columns")
      return client.setQueryData(
        ["columns", user.id],
        await api("preferences/product-columns", "PUT", columns),
      );
    if (mode === "import")
      return api(
        "products/import/" + preview.jobId + "/commit",
        "POST",
        {},
        key.current,
      );
    if (mode === "export") {
      const body = {
        format,
        scope,
        ...(scope === "selected"
          ? { ids: selected }
          : scope === "filtered"
            ? { filters: params }
            : {}),
      };
      let result = await api("products/export", "POST", body, { blob: true });
      if (result.jobId) {
        const path = "jobs/" + result.jobId + "/result";
        for (let i = 0; i < 120 && !(result instanceof Blob); i++) {
          await new Promise((r) => setTimeout(r, 1500));
          result = await api(path, "GET", undefined, { blob: true });
        }
      }
      if (!(result instanceof Blob)) throw Error("Tệp chưa sẵn sàng");
      download(result, "aroma-products." + format);
    }
  }
  function render(k, v) {
    if (k === "code")
      return (
        <Tooltip title={v}>
          <span className="sku">{v}</span>
        </Tooltip>
      );
    if (k === "pathImage") return <Photo file={v} />;
    if (k === "price") return v.toLocaleString("vi-VN") + " ₫";
    if (k === "quantity") return v.replace(/\.0+$|(?<=\.\d*[1-9])0+$/, "");
    if (k === "productType")
      return categories.find((c) => c.value === v)?.label ?? v;
    if (k === "status")
      return (
        <Tag color={v === "ACTIVE" ? "green" : "default"}>
          {choices([v])[0].label}
        </Tag>
      );
    if (k.endsWith("Date")) return new Date(v).toLocaleString("vi-VN");
    return v;
  }
  const fields = ["code", "productName", ...(pref.data ?? defaults)];
  const table = fields.map((k) => ({
    title: labels[k],
    dataIndex: k,
    width:
      k === "productName"
        ? 180
        : k === "pathImage"
          ? 58
          : k === "code"
            ? 90
            : 112,
    sorter: [
      "code",
      "productName",
      "price",
      "quantity",
      "createDate",
      "updateDate",
    ].includes(k),
    render: (v, r) =>
      k === "productName" ? (
        <Button type="link" onClick={() => open("detail", r)}>
          {v}
        </Button>
      ) : (
        render(k, v)
      ),
  }));
  table.push({
    title: "Thao tác",
    key: "actions",
    width: 202,
    render: (_, r) => (
      <Space wrap>
        {trash ? (
          can("product.update") && (
            <Button onClick={() => open("restore", r)}>Khôi phục</Button>
          )
        ) : (
          <>
            {can("product.update") && (
              <Button onClick={() => open("edit", r)}>Sửa</Button>
            )}
            {can("variant.manage") && (
              <Button onClick={() => open("options", r)}>Size</Button>
            )}
            {can("product.delete") && (
              <Button danger onClick={() => open("delete", r)}>
                Xóa
              </Button>
            )}
          </>
        )}
      </Space>
    ),
  });
  const editing = ["category", "add", "edit"].includes(mode);
  const category = mode === "category";
  const notice = error && <Alert type="error" message={error} />;
  return (
    <div className="catalog">
      <Space wrap>
        <Input.Search
          ref={search}
          defaultValue={params.q}
          placeholder="Tìm tên, mã, mô tả"
          allowClear
          onSearch={(q) => filter({ q })}
        />
        <Select
          placeholder="Danh mục"
          allowClear
          options={categories}
          onChange={(category) => filter({ category })}
          style={{ width: 160 }}
        />
        <Select
          placeholder="Trạng thái"
          allowClear
          options={choices(statuses)}
          onChange={(status) => filter({ status })}
          style={{ width: 150 }}
        />
        {["minPrice", "maxPrice"].map((k) => (
          <InputNumber
            key={k}
            placeholder={k === "minPrice" ? "Giá từ" : "Đến giá"}
            min={0}
            onChange={(v) => filter({ [k]: v })}
          />
        ))}
      </Space>
      <div style={{ marginBlock: 18 }}>
        <Space wrap>
          {Object.entries(actions).map(([k, enabled]) => (
            <Tooltip
              key={k}
              title={
                "Alt + " +
                Object.keys(hotkeys)
                  .find((key) => hotkeys[key] === k)
                  .toUpperCase()
              }
            >
              <Button
                type={k === "add" ? "primary" : "default"}
                disabled={!enabled}
                onClick={() => trigger(k)}
              >
                {titles[k]}
              </Button>
            </Tooltip>
          ))}
          {can("category.manage") && (
            <Button onClick={() => open("category")}>Danh mục</Button>
          )}
          <Button onClick={() => filter({ trash: String(!trash) })}>
            {trash ? "Về danh sách" : "Thùng rác"}
          </Button>
        </Space>
      </div>
      {!mode && notice}
      {products.error && (
        <Alert
          type="error"
          message={products.error.message}
          action={<Button onClick={() => products.refetch()}>Thử lại</Button>}
        />
      )}
      <Table
        size="middle"
        scroll={{ x: "max-content" }}
        rowKey="productId"
        rowSelection={
          trash ? undefined : { selectedRowKeys: selected, onChange: select }
        }
        columns={table}
        dataSource={products.data?.data}
        loading={products.isFetching}
        pagination={{
          current: params.page,
          pageSize: params.limit,
          pageSizeOptions: [10, 15],
          showSizeChanger: true,
          total: products.data?.meta.total,
          showTotal: (n) => n + " món",
        }}
        onChange={(p, _, s) =>
          filter({
            page: p.current,
            limit: p.pageSize,
            sort: s.order ? s.field : null,
            order: s.order ? (s.order === "ascend" ? "asc" : "desc") : null,
          })
        }
      />
      <Modal
        title={titles[mode]}
        open={!!mode}
        destroyOnHidden
        maskClosable={!busy}
        onCancel={() => !busy && close()}
        confirmLoading={mode !== "import" && busy}
        okText={
          editing ? "Lưu" : mode === "import" ? "Nhập dữ liệu" : "Xác nhận"
        }
        cancelText="Đóng"
        okButtonProps={{
          disabled: busy || (mode === "import" && !preview?.commitAllowed),
        }}
        onOk={() => (editing ? form.submit() : execute(submit))}
        {...(["detail", "options"].includes(mode) ? { footer: null } : {})}
      >
        {notice}
        {editing && (
          <>
            {category && (
              <Select
                placeholder="Chọn danh mục để sửa"
                allowClear
                style={{ width: "100%" }}
                options={categories}
                onChange={(v) => {
                  const c = cats.data.find((c) => c.id === v);
                  setRow(c);
                  form.resetFields();
                  form.setFieldsValue(
                    c || {
                      code: "",
                      name: "",
                      slug: "",
                      status: "ACTIVE",
                      sortOrder: 0,
                    },
                  );
                }}
              />
            )}
            <Form
              form={form}
              layout="vertical"
              initialValues={
                row ??
                (category
                  ? { sortOrder: 0, status: "ACTIVE" }
                  : {
                      quantity: "0",
                      unit: "ly",
                      status: "DRAFT",
                      trackingMode: "STOCK",
                    })
              }
              onFinish={(data) => execute(() => save(data))}
            >
              {(category
                ? ["code", "name", "slug", "sortOrder", "status"]
                : [
                    "code",
                    "productName",
                    "productType",
                    "price",
                    "unit",
                    "quantity",
                    "trackingMode",
                    "status",
                    "description",
                  ]
              ).map((k) => (
                <Form.Item
                  key={k}
                  name={k}
                  label={labels[k]}
                  rules={[
                    {
                      required: k !== "description",
                      message: "Vui lòng nhập " + labels[k],
                    },
                  ]}
                >
                  {k === "productType" ? (
                    <Select options={categories} />
                  ) : k === "status" ? (
                    <Select
                      options={choices(category ? statuses.slice(1) : statuses)}
                    />
                  ) : k === "trackingMode" ? (
                    <Select
                      disabled={!!row}
                      options={choices(["STOCK", "RECIPE"])}
                    />
                  ) : k === "price" || k === "sortOrder" ? (
                    <InputNumber min={0} precision={0} />
                  ) : k === "quantity" ? (
                    <Input disabled={!!row} />
                  ) : k === "description" ? (
                    <Input.TextArea maxLength={2000} />
                  ) : (
                    <Input />
                  )}
                </Form.Item>
              ))}
              {!category && (
                <Space>
                  <Photo file={image} />
                  <Upload
                    showUploadList={false}
                    accept="image/jpeg,image/png,image/webp"
                    beforeUpload={(file) => {
                      const body = new FormData();
                      body.append("purpose", "MENU");
                      body.append("file", file);
                      execute(
                        async () =>
                          setImage(
                            (await api("files", "POST", body)).storageKey,
                          ),
                        false,
                      );
                      return false;
                    }}
                  >
                    <Button>Chọn ảnh</Button>
                  </Upload>
                </Space>
              )}
              {category && row?.id && (
                <Button
                  danger
                  onClick={() =>
                    Modal.confirm({
                      title: "Xóa danh mục?",
                      onOk: () =>
                        execute(() =>
                          api("categories/" + row.id, "DELETE", undefined, {
                            headers: { "If-Match": String(row.version) },
                          }),
                        ),
                    })
                  }
                >
                  Xóa danh mục
                </Button>
              )}
            </Form>
          </>
        )}
        {mode === "detail" && (
          <dl>
            <dt>ProductID</dt>
            <dd>{row.productId}</dd>
            {["code", "productName", ...optional].map((k) => (
              <div key={k}>
                <dt>{labels[k]}</dt>
                <dd>{render(k, row[k])}</dd>
              </div>
            ))}
          </dl>
        )}
        {mode === "options" && <Options product={row} close={close} />}
        {["delete", "duplicate", "restore"].includes(mode) && (
          <p>
            {titles[mode]} · {ids.length} mục đã chọn?
          </p>
        )}
        {mode === "columns" && (
          <>
            <Checkbox.Group
              options={optional.map((value) => ({
                value,
                label: labels[value],
              }))}
              value={columns}
              onChange={setColumns}
            />
            <Button onClick={() => setColumns(defaults)}>Đặt lại</Button>
          </>
        )}
        {["import", "export"].includes(mode) && (
          <Select
            value={format}
            options={choices(["xlsx", "csv", "json", "xml"])}
            onChange={(v) => {
              setFormat(v);
              setPreview(null);
            }}
          />
        )}
        {mode === "export" && (
          <Select
            value={scope}
            onChange={setScope}
            options={[
              { value: "filtered", label: "Theo bộ lọc" },
              {
                value: "selected",
                label: "Đã chọn",
                disabled: !selected.length,
              },
              { value: "all", label: "Tất cả" },
            ]}
          />
        )}
        {mode === "import" && (
          <>
            <Button
              onClick={() =>
                execute(
                  async () =>
                    download(
                      await api(
                        "products/import/template?format=" + format,
                        "GET",
                        undefined,
                        { blob: true },
                      ),
                      "template." + format,
                    ),
                  false,
                )
              }
            >
              Tải mẫu
            </Button>
            <Checkbox
              checked={upsert}
              onChange={(e) => {
                setUpsert(e.target.checked);
                setPreview(null);
              }}
            >
              Cập nhật theo mã
            </Checkbox>
            <Upload
              showUploadList={false}
              beforeUpload={(file) => {
                const data = new FormData();
                data.append("format", format);
                data.append("mode", upsert ? "UPSERT" : "CREATE");
                data.append("file", file);
                setPreview(null);
                execute(
                  async () =>
                    setPreview(
                      await api("products/import/preview", "POST", data),
                    ),
                  false,
                );
                return false;
              }}
            >
              <Button disabled={busy} aria-busy={busy}>
                {busy ? "Đang xử lý…" : "Kiểm tra tệp"}
              </Button>
            </Upload>
            {preview && (
              <>
                <p>
                  {preview.validRows}/{preview.rows} dòng hợp lệ
                </p>
                <Table
                  rowKey={(r) => r.row + r.field}
                  dataSource={preview.errors}
                  columns={["row", "field", "code"].map((dataIndex) => ({
                    dataIndex,
                    title: dataIndex,
                  }))}
                />
              </>
            )}
          </>
        )}
      </Modal>
    </div>
  );
}
