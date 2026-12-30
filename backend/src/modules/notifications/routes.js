import { Router } from "express";
import { z } from "zod";
import { staffAccess } from "../catalog/routes.js";
import { query, one, transaction } from "../auth/repository.js";
import { id } from "../auth/validator.js";
import { found } from "../catalog/service.js";
const scope = `store_id=$store AND recipient_user_id=$actor AND EXISTS(
 SELECT 1 FROM user_roles ur JOIN role_permissions rp ON rp.role_id=ur.role_id JOIN permissions p ON p.id=rp.permission_id
 WHERE ur.user_id=$actor AND p.code=notifications.permission_code)`;
export function noticeRoutes(cfg) {
  const r = Router(),
    allow = staffAccess(cfg)("notification.read");
  r.get("/notifications", allow, async (req, res) => {
    const { before, unread } = z
      .strictObject({
        before: id.optional(),
        unread: z.enum(["true", "false"]).optional(),
      })
      .parse(req.query);
    const result = await transaction(async (t) => {
      const items = await query(
        "SELECT id,type,payload_json payload,created_at createdAt,read_at readAt FROM notifications WHERE " +
          scope +
          (before ? " AND id<$before" : "") +
          (unread === "true" ? " AND read_at IS NULL" : "") +
          " ORDER BY id DESC LIMIT 31",
        { ...req.ctx, before },
        t,
      );
      const { n } = await one(
        "SELECT COUNT(*) n FROM notifications WHERE " +
          scope +
          " AND read_at IS NULL",
        req.ctx,
        t,
      );
      return {
        items: items.slice(0, 30),
        next: items.length > 30 ? items[29].id : null,
        unread: Number(n),
      };
    });
    res.ok(result);
  });
  r.patch("/notifications/:id/read", allow, async (req, res) => {
    const bind = { ...req.ctx, key: id.parse(req.params.id) };
    await transaction(async (t) => {
      found(
        await one(
          "SELECT id FROM notifications WHERE id=$key AND " +
            scope +
            " FOR UPDATE",
          bind,
          t,
        ),
      );
      await query(
        "UPDATE notifications SET read_at=UTC_TIMESTAMP(6),version=version+1 WHERE id=$key AND read_at IS NULL",
        bind,
        t,
      );
    });
    res.ok({ id: bind.key });
  });
  r.post("/notifications/read-all", allow, async (req, res) => {
    await query(
      "UPDATE notifications SET read_at=UTC_TIMESTAMP(6),version=version+1 WHERE read_at IS NULL AND " +
        scope,
      req.ctx,
    );
    res.ok({ read: true });
  });
  return r;
}
