import { useEffect, useState } from "react";
import { Drawer, Button, Alert, Checkbox, Badge, Spin, message } from "antd";
import { io } from "socket.io-client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api, accessToken } from "../services/auth";
export function Inbox({ user }) {
  const key = "aroma.notices." + user.id;
  const [open, toggle] = useState(false),
    [before, move] = useState(),
    [unread, filter] = useState(false),
    [notify, enable] = useState(localStorage.getItem(key) === "yes");
  const client = useQueryClient();
  const path =
    "notifications?" +
    new URLSearchParams({ unread, ...(before ? { before } : {}) });
  const { data, error, isLoading } = useQuery({
    queryKey: ["inbox", user.id, path],
    queryFn: () => api(path),
    refetchInterval: 30000,
    gcTime: 0,
  });
  useEffect(() => {
    const socket = io({
      transports: ["websocket"],
      auth: (done) => done({ token: accessToken() }),
    });
    const sync = () =>
      client.invalidateQueries({ queryKey: ["inbox", user.id] });
    socket.on("connect", sync);
    socket.on("notification.created", () => {
      sync();
      if (
        notify &&
        document.hidden &&
        window.Notification?.permission === "granted"
      )
        new Notification("Aroma Coffee", {
          body: "Bạn có thông báo mới",
          tag: key,
        });
    });
    return () => socket.close();
  }, [client, user.id, notify, key]);
  async function read(id) {
    try {
      await api(
        id ? "notifications/" + id + "/read" : "notifications/read-all",
        id ? "PATCH" : "POST",
        {},
      );
      await client.invalidateQueries({ queryKey: ["inbox", user.id] });
    } catch (e) {
      message.error(e.message);
    }
  }
  return (
    <>
      <Button
        onClick={() => {
          move();
          toggle(true);
        }}
      >
        Thông báo <Badge count={data?.unread ?? 0} />
      </Button>
      <Drawer title="Thông báo" open={open} onClose={() => toggle(false)}>
        <div style={{ display: "grid", gap: 14 }}>
          <Checkbox
            checked={unread}
            onChange={(e) => {
              move();
              filter(e.target.checked);
            }}
          >
            Chỉ hiện chưa đọc
          </Checkbox>
          {"Notification" in window && (
            <Checkbox
              checked={notify}
              onChange={async (e) => {
                const yes =
                  e.target.checked &&
                  (await Notification.requestPermission()) === "granted";
                enable(yes);
                localStorage.setItem(key, yes ? "yes" : "no");
              }}
            >
              Báo trên thiết bị này
            </Checkbox>
          )}
          <Button disabled={!data?.unread} onClick={() => read()}>
            Đọc tất cả
          </Button>
          {isLoading && <Spin />}
          {error && <Alert type="error" message={error.message} />}
          {data?.items.length === 0 && <p>Không có thông báo.</p>}
          {data?.items.map((n) => (
            <article
              key={n.id}
              style={{
                borderBottom: "1px solid var(--line)",
                paddingBottom: 14,
              }}
            >
              <time>{new Date(n.createdAt).toLocaleString("vi-VN")}</time>
              <div style={{ fontWeight: n.readAt ? 400 : 700, marginBlock: 8 }}>
                {n.payload.message} #{n.payload.reference}
              </div>
              {!n.readAt && (
                <Button size="small" onClick={() => read(n.id)}>
                  Đánh dấu đã đọc
                </Button>
              )}
            </article>
          ))}
          {before && <Button onClick={() => move()}>Mới nhất</Button>}
          {data?.next && (
            <Button onClick={() => move(data.next)}>Xem cũ hơn</Button>
          )}
        </div>
      </Drawer>
    </>
  );
}
