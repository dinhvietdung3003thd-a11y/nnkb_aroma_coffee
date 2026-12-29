import { useState } from "react";
import {
  Alert,
  Button,
  Form,
  Input,
  Modal,
  Select,
  Table,
  Tag,
  Popconfirm,
  Space,
} from "antd";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../services/auth";
import { Credentials } from "./Account";
async function list(path) {
  const all = [];
  for (let page = 1; ; page++) {
    const batch = await api(path + "?limit=100&page=" + page);
    all.push(...batch);
    if (batch.length < 100) return all;
  }
}
export default function Admin({ page }) {
  const client = useQueryClient();
  const [edit, setEdit] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const users = page === "users";
  const audit = page === "audit";
  const path = audit ? "audit-logs" : page;
  const items = useQuery({ queryKey: [path], queryFn: () => list(path) });
  const options = useQuery({
    queryKey: [users ? "roles" : "permissions"],
    queryFn: () => list(users ? "roles" : "permissions"),
    enabled: !audit,
  });
  async function run(endpoint, method, data) {
    setError("");
    setBusy(true);
    try {
      await api(endpoint, method, data);
      setEdit(null);
      await client.invalidateQueries({ queryKey: [path] });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function save(data) {
    if (!edit.id) return run(page, "POST", data);
    const action = users ? "roles" : "permissions";
    return run(
      page + "/" + edit.id + (edit.rename ? "" : "/" + action),
      edit.rename ? "PATCH" : "PUT",
      { ...data, version: edit.version },
    );
  }
  const fields = audit
    ? ["createdAt", "action", "actorId", "entityId", "requestId"]
    : users
      ? ["displayName", "email", "status"]
      : ["code", "name"];
  const titles = {
    createdAt: "Thời điểm",
    action: "Thao tác",
    actorId: "Người thực hiện",
    entityId: "Đối tượng",
    requestId: "Mã yêu cầu",
    displayName: "Họ tên",
    email: "Email",
    status: "Trạng thái",
    code: "Mã",
    name: "Tên vai trò",
  };
  const columns = fields.map((key) => ({
    title: titles[key],
    dataIndex: key,
    render: (v) =>
      key === "createdAt" ? new Date(v).toLocaleString("vi-VN") : v,
  }));
  if (users)
    columns.push({
      title: "Vai trò",
      render: (_, r) =>
        options.data
          ?.filter((x) => r.roleIds?.includes(x.id))
          .map((x) => <Tag key={x.id}>{x.code}</Tag>),
    });
  if (!audit)
    columns.push({
      title: "Thao tác",
      render: (_, r) => (
        <Space>
          <Button
            disabled={!users && ["OWNER", "CUSTOMER"].includes(r.code)}
            onClick={() => setEdit(r)}
          >
            {users ? "Gán vai trò" : "Phân quyền"}
          </Button>
          {users ? (
            <Popconfirm
              title="Thay đổi trạng thái và thu hồi phiên?"
              onConfirm={() =>
                run("users/" + r.id + "/status", "PATCH", {
                  version: r.version,
                  status: r.status === "ACTIVE" ? "DISABLED" : "ACTIVE",
                })
              }
            >
              <Button danger>
                {r.status === "ACTIVE" ? "Khóa" : "Mở khóa"}
              </Button>
            </Popconfirm>
          ) : (
            <Button onClick={() => setEdit({ ...r, rename: true })}>
              Đổi tên
            </Button>
          )}
        </Space>
      ),
    });
  const notice = error && <Alert type="error" message={error} />;
  return (
    <>
      {!edit && notice}
      {(items.error || options.error) && (
        <Alert
          type="error"
          message="Không tải được dữ liệu"
          action={
            <Button onClick={() => client.invalidateQueries()}>Thử lại</Button>
          }
        />
      )}
      {!audit && (
        <Button
          type="primary"
          onClick={() => {
            setError("");
            setEdit({});
          }}
        >
          {users ? "Tạo nhân viên" : "Tạo vai trò"}
        </Button>
      )}
      <Table
        rowKey="id"
        columns={columns}
        loading={items.isPending}
        dataSource={items.data}
        pagination={{ pageSize: 10 }}
        scroll={{ x: 800 }}
      />
      <Modal
        title={edit?.id ? "Cập nhật" : "Tạo mới"}
        open={!!edit}
        destroyOnHidden
        footer={null}
        onCancel={() => setEdit(null)}
      >
        {notice}
        {edit && (
          <Form layout="vertical" initialValues={edit} onFinish={save}>
            {!edit.id && users && (
              <Credentials fields={["displayName", "email", "password"]} />
            )}
            {!edit.id && !users && (
              <Form.Item
                name="code"
                label="Mã vai trò"
                rules={[{ required: true, pattern: /^[A-Z][A-Z0-9_]{1,47}$/ }]}
              >
                <Input />
              </Form.Item>
            )}
            {!users && (!edit.id || edit.rename) ? (
              <Form.Item
                name="name"
                label="Tên vai trò"
                rules={[{ required: true }]}
              >
                <Input />
              </Form.Item>
            ) : (
              <Form.Item
                name={users ? "roleIds" : "permissionIds"}
                label={users ? "Vai trò" : "Quyền (cần auth.self)"}
                rules={[{ required: true }]}
              >
                <Select
                  mode="multiple"
                  options={options.data?.map((r) => ({
                    label: r.code,
                    value: r.id,
                    disabled:
                      !users &&
                      ["role.manage", "settings.manage"].includes(r.code),
                  }))}
                />
              </Form.Item>
            )}
            <Button type="primary" htmlType="submit" loading={busy}>
              Lưu
            </Button>
          </Form>
        )}
      </Modal>
    </>
  );
}
