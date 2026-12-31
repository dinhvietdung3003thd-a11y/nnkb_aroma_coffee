import { useState } from "react";
import {
  Button,
  QRCode,
  Modal,
  Select,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Tag,
  Alert,
} from "antd";
import { useData, useWrite, labels } from "./shared";
export function Floor({ choose, manage }) {
  const [area, setArea] = useState(),
    [selected, setSelected] = useState(),
    [edit, setEdit] = useState(),
    [target, setTarget] = useState();
  const { send, busy } = useWrite();
  const areas = useData("areas"),
    tables = useData("tables");
  const zones = areas.data ?? [],
    rows = tables.data ?? [],
    active = zones.find((a) => a.id === area) ?? zones[0];
  const current = rows.find((t) => t.id === selected),
    dest = rows.find((t) => t.id === target);
  const opts = zones.map((a) => ({
    value: a.id,
    label: a.floor + " · " + a.name,
  }));
  const list = rows.filter((t) => t.areaId === active?.id);
  const close = () => {
    setSelected();
    setTarget();
    setEdit();
  };
  if (areas.error || tables.error)
    return <Alert type="error" message="Không tải được sơ đồ bàn" />;
  return (
    <>
      <div className="tools">
        <Select
          aria-label="Khu vực"
          value={active?.id}
          options={opts}
          onChange={setArea}
        />
        <Tag>
          {list.filter((t) => t.status === "FREE").length} / {list.length} bàn
          trống
        </Tag>
        <Button type="primary" onClick={() => choose({})}>
          Mang đi
        </Button>
        {manage && (
          <>
            <Button onClick={() => setEdit({ kind: "areas" })}>+ Khu</Button>
            {active && (
              <>
                <Button onClick={() => setEdit({ ...active, kind: "areas" })}>
                  Sửa khu
                </Button>
                <Button
                  onClick={() => setEdit({ kind: "tables", areaId: active.id })}
                >
                  + Bàn
                </Button>
              </>
            )}
          </>
        )}
      </div>
      <div className="tiles">
        {list.map((t) => (
          <button
            key={t.id}
            className={"tile " + t.status}
            onClick={() => setSelected(t.id)}
          >
            <span>{t.capacity} chỗ</span>
            <strong>{t.code}</strong>
            {labels[t.status]}
          </button>
        ))}
      </div>
      {current && !edit && (
        <Modal
          open
          title={"Bàn " + current.code}
          footer={null}
          onCancel={close}
        >
          <div className="tools">
            {current.status === "FREE" && (
              <Button
                type="primary"
                loading={busy}
                onClick={() =>
                  send("tables/" + selected + "/sessions", {}, "POST", (r) =>
                    choose({ ...current, sessionId: r.id }),
                  )
                }
              >
                Mở bàn
              </Button>
            )}
            {!current.sessionId && manage && (
              <Button onClick={() => setEdit({ ...current, kind: "tables" })}>
                Sửa bàn
              </Button>
            )}
            {current.status === "RESERVED" && (
              <p>
                Xác nhận khách đã đến trong danh sách đặt bàn trước khi mở bàn.
              </p>
            )}
            {current.sessionId && (
              <>
                <Button type="primary" onClick={() => choose(current)}>
                  Lên món
                </Button>
                <Button
                  onClick={() =>
                    send(
                      "table-sessions/" + current.sessionId + "/guest-code",
                      { version: current.sessionVersion },
                      "POST",
                      (data) =>
                        Modal.info({
                          title: "Xác nhận bàn " + current.code,
                          content: (
                            <div>
                              <QRCode
                                value={
                                  location.origin +
                                  "/qr/" +
                                  current.qrPublicCode
                                }
                              />
                              <p>Mã dùng tại bàn</p>
                              <strong
                                style={{ fontSize: 28, letterSpacing: 3 }}
                              >
                                {data.pin}
                              </strong>
                              <p>
                                Hết hạn lúc{" "}
                                {new Date(data.expiresAt).toLocaleTimeString(
                                  "vi-VN",
                                )}
                              </p>
                            </div>
                          ),
                        }),
                    )
                  }
                >
                  Mã gọi món
                </Button>
                <Popconfirm
                  title="Đóng phiên bàn?"
                  onConfirm={() =>
                    send(
                      "table-sessions/" + current.sessionId + "/close",
                      { version: current.sessionVersion },
                      "POST",
                      close,
                    )
                  }
                >
                  <Button>Đóng bàn</Button>
                </Popconfirm>
                <Select
                  placeholder="Chọn bàn đích"
                  onChange={setTarget}
                  options={rows
                    .filter(
                      (t) =>
                        t.id !== selected &&
                        ["FREE", "OCCUPIED"].includes(t.status),
                    )
                    .map((t) => ({
                      value: t.id,
                      label: t.code + " · " + labels[t.status],
                    }))}
                />
                {dest && (
                  <Popconfirm
                    title={"Xác nhận sang " + dest.code + "?"}
                    onConfirm={() =>
                      send(
                        "table-sessions/" +
                          (dest.sessionId
                            ? "merge"
                            : current.sessionId + "/move"),
                        {
                          version: current.sessionVersion,
                          targetTableId: dest.id,
                          ...(dest.sessionId
                            ? {
                                sessionId: current.sessionId,
                                targetVersion: dest.sessionVersion,
                              }
                            : {}),
                        },
                        "POST",
                        close,
                      )
                    }
                  >
                    <Button>
                      {dest.sessionId ? "Ghép bàn" : "Chuyển bàn"}
                    </Button>
                  </Popconfirm>
                )}
              </>
            )}
          </div>
        </Modal>
      )}
      {edit && (
        <Modal
          open
          title={edit.kind === "areas" ? "Khu vực" : "Thông tin bàn"}
          footer={null}
          onCancel={close}
        >
          <Form
            layout="vertical"
            initialValues={{
              capacity: 2,
              status: "FREE",
              sortOrder: 0,
              ...edit,
            }}
            onFinish={(values) =>
              send(
                edit.kind + (edit.id ? "/" + edit.id : ""),
                { ...values, ...(edit.id ? { version: edit.version } : {}) },
                edit.id ? "PATCH" : "POST",
                close,
              )
            }
          >
            {(edit.kind === "areas"
              ? [
                  ["name", "Tên khu"],
                  ["floor", "Tầng"],
                  ["sortOrder", "Thứ tự", <InputNumber min={0} />],
                ]
              : [
                  ["code", "Mã bàn"],
                  ["capacity", "Số chỗ", <InputNumber min={1} />],
                  ["areaId", "Khu", <Select options={opts} />],
                  [
                    "status",
                    "Tình trạng",
                    <Select
                      options={["FREE", "MAINTENANCE"].map((value) => ({
                        value,
                        label: labels[value],
                      }))}
                    />,
                  ],
                ]
            ).map(([k, label, node]) => (
              <Form.Item
                key={k}
                name={k}
                label={label}
                rules={[{ required: true }]}
              >
                {node ?? <Input />}
              </Form.Item>
            ))}
            <Button type="primary" htmlType="submit" loading={busy}>
              Lưu
            </Button>
            {edit.id && edit.kind === "areas" && (
              <Popconfirm
                title="Xóa khu trống?"
                onConfirm={() =>
                  send(
                    "areas/" + edit.id,
                    { version: edit.version },
                    "DELETE",
                    close,
                  )
                }
              >
                <Button danger>Xóa khu</Button>
              </Popconfirm>
            )}
          </Form>
        </Modal>
      )}
    </>
  );
}
