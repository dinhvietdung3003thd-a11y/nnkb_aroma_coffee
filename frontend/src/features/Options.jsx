import { useState } from "react";
import {
  Form,
  Input,
  InputNumber,
  Button,
  Checkbox,
  Select,
  Tabs,
  Alert,
  Spin,
} from "antd";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../services/auth";
function Editor({ variant, items, path, run }) {
  const [form] = Form.useForm();
  const [row, setRow] = useState(null);
  const code = variant ? "sku" : "code";
  const label = variant ? "label" : "name";
  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={{ status: "ACTIVE", isDefault: true }}
      onFinish={(data) =>
        run(() =>
          api(
            row ? (variant ? "variants/" : "toppings/") + row.id : path,
            row ? "PATCH" : "POST",
            row ? { ...data, version: row.version } : data,
          ),
        )
      }
    >
      <Select
        placeholder="Chọn để sửa hoặc nhập mới"
        style={{ width: "100%" }}
        allowClear
        options={items.map((r) => ({ value: r.id, label: r[label] }))}
        onChange={(id) => {
          const r = items.find((x) => x.id === id);
          setRow(r);
          form.resetFields();
          if (r) form.setFieldsValue(r);
        }}
      />
      <Form.Item name={code} label="Mã" rules={[{ required: true }]}>
        <Input />
      </Form.Item>
      <Form.Item name={label} label="Tên" rules={[{ required: true }]}>
        <Input />
      </Form.Item>
      <Form.Item name="price" label="Giá (₫)" rules={[{ required: true }]}>
        <InputNumber min={0} precision={0} />
      </Form.Item>
      {variant && (
        <Form.Item name="isDefault" valuePropName="checked">
          <Checkbox>Size mặc định</Checkbox>
        </Form.Item>
      )}
      <Form.Item name="status" label="Trạng thái">
        <Select
          options={[
            { value: "ACTIVE", label: "Hoạt động" },
            { value: "INACTIVE", label: "Ngừng bán" },
          ]}
        />
      </Form.Item>
      <Button htmlType="submit" type="primary">
        Lưu
      </Button>
    </Form>
  );
}
function Links({ items, options, save }) {
  const links = !!options;
  return (
    <Form layout="vertical" initialValues={{ items }} onFinish={save}>
      <Form.List name="items">
        {(fields, { add, remove }) => (
          <>
            {fields.map(({ key, name }) => (
              <article key={key}>
                <Form.Item
                  name={[name, links ? "toppingId" : "name"]}
                  label={links ? "Topping" : "Tên tùy chọn"}
                  rules={[{ required: true }]}
                >
                  {links ? (
                    <Select
                      options={options.map((o) => ({
                        value: o.id,
                        label: o.name,
                      }))}
                    />
                  ) : (
                    <Input />
                  )}
                </Form.Item>
                {!links && (
                  <Form.Item
                    name={[name, "options"]}
                    label="Các lựa chọn"
                    rules={[{ required: true }]}
                  >
                    <Select mode="tags" />
                  </Form.Item>
                )}
                <Form.Item
                  name={[name, links ? "minQty" : "minSelect"]}
                  label="Tối thiểu"
                >
                  <InputNumber precision={0} min={0} />
                </Form.Item>
                <Form.Item
                  name={[name, links ? "maxQty" : "maxSelect"]}
                  label="Tối đa"
                >
                  <InputNumber precision={0} min={1} />
                </Form.Item>
                <Button danger onClick={() => remove(name)}>
                  Bỏ
                </Button>
              </article>
            ))}
            <Button
              onClick={() =>
                add(
                  links
                    ? { minQty: 0, maxQty: 1 }
                    : { minSelect: 0, maxSelect: 1 },
                )
              }
            >
              Thêm dòng
            </Button>
          </>
        )}
      </Form.List>
      <Button type="primary" htmlType="submit">
        Lưu
      </Button>
    </Form>
  );
}
export default function Options({ product, close }) {
  const cache = useQueryClient();
  const [error, fail] = useState("");
  const base = "products/" + product.productId + "/";
  const sizes = useQuery({
    queryKey: [base],
    queryFn: () => api(base + "variants", "GET", undefined, { full: true }),
  });
  const tops = useQuery({
    queryKey: ["toppings"],
    queryFn: () => api("toppings"),
  });
  if (sizes.error || tops.error)
    return <Alert message="Không tải được tùy chọn" />;
  if (!sizes.data || !tops.data) return <Spin />;
  async function run(fn) {
    try {
      await fn();
      cache.invalidateQueries();
      close();
    } catch (e) {
      fail(e.message);
    }
  }
  const save = (path) => (data) =>
    run(() => api(base + path, "PUT", { ...data, version: product.version }));
  return (
    <>
      {error && <Alert type="error" message={error} />}
      <Tabs
        items={[
          {
            key: "sizes",
            label: "Size",
            children: (
              <Editor
                variant
                path={base + "variants"}
                run={run}
                items={sizes.data.data}
              />
            ),
          },
          {
            key: "toppings",
            label: "Topping",
            children: <Editor path="toppings" run={run} items={tops.data} />,
          },
          {
            key: "links",
            label: "Gắn topping",
            children: (
              <Links
                options={tops.data}
                items={sizes.data.meta.toppings}
                save={save("toppings")}
              />
            ),
          },
          {
            key: "options",
            label: "Đường, đá",
            children: (
              <Links items={sizes.data.meta.options} save={save("options")} />
            ),
          },
        ]}
      />
    </>
  );
}
