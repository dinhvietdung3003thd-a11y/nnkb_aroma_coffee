import { useEffect, useState, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { io } from "socket.io-client";
import { message } from "antd";
import { api, accessToken } from "../../services/auth";
export const currency = (n) => Number(n).toLocaleString("vi-VN") + " ₫";
export const labels = {
  RESERVED: "Đã đặt",
  FREE: "Còn trống",
  OCCUPIED: "Có khách",
  MAINTENANCE: "Bảo trì",
  WAITING_PAYMENT: "Chờ thanh toán",
  PENDING: "Chờ duyệt",
  CONFIRMED: "Đã gửi",
  QUEUED: "Chờ pha",
  PREPARING: "Đang làm",
  READY: "Sẵn sàng",
  SERVED: "Đã phục vụ",
  COMPLETED: "Hoàn tất",
  CANCELLED: "Đã hủy",
};
export function useData(path, enabled = true) {
  return useQuery({
    queryKey: ["counter", path],
    queryFn: () => api(path),
    enabled,
    retry: 1,
    refetchInterval: 30000,
  });
}
export function useRealtime() {
  const client = useQueryClient();
  const [online, setOnline] = useState(false);
  useEffect(() => {
    let disposed = false,
      timer,
      dirty = false,
      syncing = false;
    const seen = new Set(),
      versions = new Map();
    async function sync() {
      dirty = true;
      if (syncing) return;
      syncing = true;
      while (dirty && !disposed) {
        dirty = false;
        await client.invalidateQueries({ queryKey: ["counter"] });
      }
      syncing = false;
      if (!disposed) setOnline(socket.connected);
    }
    const socket = io({
      transports: ["websocket"],
      auth: (done) => done({ token: accessToken() }),
    });
    socket.on("connect", sync);
    socket.onAny((name, e) => {
      if (!e?.data) return;
      const k = name + ":" + (e.data.kind ?? "") + ":" + e.aggregateId;
      if (seen.has(e.eventId) || (versions.get(k) ?? 0) >= e.version) return;
      if (seen.size >= 1000) {
        seen.clear();
        versions.clear();
      }
      seen.add(e.eventId);
      versions.set(k, e.version);
      sync();
    });
    function retry() {
      setOnline(false);
      clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          await api("auth/me");
          if (!disposed) socket.connect();
        } catch {
          if (!disposed) retry();
        }
      }, 4000);
    }
    socket.on("disconnect", retry).on("connect_error", retry);
    return () => {
      disposed = true;
      socket.offAny();
      socket.removeAllListeners();
      socket.close();
      clearTimeout(timer);
    };
  }, [client]);
  return online;
}
export function useWrite() {
  const client = useQueryClient(),
    keys = useRef(new Map()),
    lock = useRef(false);
  const [busy, setBusy] = useState(false);
  async function send(path, body = {}, method = "POST", done) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    const hash = JSON.stringify([path, method, body]);
    if (!keys.current.has(hash)) keys.current.set(hash, crypto.randomUUID());
    try {
      const result = await api(path, method, body, {
        headers: { "Idempotency-Key": keys.current.get(hash) },
      });
      keys.current.delete(hash);
      done?.(result);
    } catch (e) {
      message.error(e.message);
    } finally {
      await client.invalidateQueries({ queryKey: ["counter"] });
      lock.current = false;
      setBusy(false);
    }
  }
  return { busy, send };
}
export function Extras({ item }) {
  return (
    <div className="extras">
      {[
        ...Object.values(item.options).flat(),
        ...item.toppings.map((t) => t.qty + " × " + t.name),
        item.note,
      ]
        .filter(Boolean)
        .join(" · ")}
    </div>
  );
}
