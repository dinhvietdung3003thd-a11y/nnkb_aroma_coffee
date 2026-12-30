import { observe } from "../ops.js";
import { pump } from "../modules/notifications/dispatch.js";
import { Server } from "socket.io";
import { randomUUID } from "node:crypto";
import { authService } from "../modules/auth/service.js";
import { query, one } from "../modules/auth/repository.js";
export function attach(server, cfg) {
  const io = new Server(server, {
    transports: ["websocket"],
    maxHttpBufferSize: 4096,
    allowRequest: (req, done) =>
      done(null, req.headers.origin === cfg.APP_BASE_URL),
  });
  const auth = authService(cfg);
  async function authorize(socket) {
    const store = await one(
      "SELECT id FROM stores WHERE code=$code AND status='ACTIVE'",
      { code: cfg.STORE_CODE },
    );
    const { actor, user } = await auth.authenticate(
      { store: store.id, requestId: randomUUID() },
      socket.handshake.auth.token,
    );
    const rooms = ["user:" + actor];
    for (const [permission, room] of [
      ["order.read", "staff"],
      ["kitchen.read", "kds"],
      ["payment.create", "payments"],
      ["stock.read", "inventory"],
    ])
      if (user.permissions.includes(permission))
        rooms.push("store:" + store.id + ":" + room);
    if (rooms.length === 1 && !user.permissions.includes("notification.read"))
      throw Error("Forbidden");
    for (const room of socket.rooms)
      if (room !== socket.id && !rooms.includes(room)) socket.leave(room);
    socket.join(rooms);
  }
  io.use((socket, next) =>
    authorize(socket).then(
      () => next(),
      () => next(Error("Unauthorized")),
    ),
  );
  const stopMetrics = observe(io);
  let busy = false,
    lastCheck = 0;
  async function publish() {
    if (busy) return;
    busy = true;
    try {
      for (let i = 0; i < 10; i++) {
        const recipients = await pump();
        if (!recipients.length) break;
        for (const { recipient } of recipients)
          io.to("user:" + recipient).emit("notification.created", {});
      }
      const rows = await query(
        "SELECT * FROM outbox_events WHERE status='PENDING' AND event_type IN ('table.updated','order.created','order.updated','item.status','payment.updated','invoice.issued','inventory.low') ORDER BY id LIMIT 100",
      );
      if (!rows.length && Date.now() - lastCheck < 15000) return;
      await Promise.all(
        [...io.sockets.sockets.values()].map((socket) =>
          authorize(socket).catch(() => socket.disconnect(true)),
        ),
      );
      lastCheck = Date.now();
      for (const row of rows) {
        const room = "store:" + row.store_id + ":";
        const target = io.to(room + "staff");
        const type = row.event_type;
        const message = {
          eventId: row.event_id,
          type,
          aggregateId: row.aggregate_id,
          version: Number(row.version),
          occurredAt: row.created_at,
          data: row.payload_json,
        };
        if (["payment.updated", "invoice.issued"].includes(type))
          io.to(room + "payments").emit(type, message);
        else if (type === "inventory.low")
          io.to(room + "inventory").emit(type, message);
        else target.to(room + "kds").emit(type, message);
        await query("UPDATE outbox_events SET status='SENT' WHERE id=$id", {
          id: row.id,
        });
      }
    } finally {
      busy = false;
    }
  }
  const timer = setInterval(
    () => publish().catch(() => console.error("Order delivery unavailable")),
    500,
  );
  return () => {
    stopMetrics();
    clearInterval(timer);
    io.disconnectSockets(true);
  };
}
