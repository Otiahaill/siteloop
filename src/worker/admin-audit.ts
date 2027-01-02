import { desc } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { newId } from "./crypto";
import { adminAuditLog } from "./db/schema";

type Db = DrizzleD1Database<Record<string, never>>;

export type AuditInput = {
  actorUserId?: string | null;
  actorEmail?: string;
  action: string;
  targetType?: string;
  targetId?: string;
  targetLabel?: string;
  reason?: string;
  before?: unknown;
  after?: unknown;
  ip?: string;
  userAgent?: string;
};

export function clientIp(request: Request) {
  return request.headers.get("CF-Connecting-IP") || request.headers.get("X-Forwarded-For") || "";
}

export async function appendAudit(db: Db, input: AuditInput) {
  const row = {
    id: newId("aud"),
    actorUserId: input.actorUserId ?? null,
    actorEmail: input.actorEmail ?? "",
    action: input.action,
    targetType: input.targetType ?? "",
    targetId: input.targetId ?? "",
    targetLabel: input.targetLabel ?? "",
    reason: input.reason ?? "",
    beforeJson: input.before === undefined ? "" : JSON.stringify(input.before),
    afterJson: input.after === undefined ? "" : JSON.stringify(input.after),
    ip: input.ip ?? "",
    userAgent: input.userAgent ?? "",
    createdAt: new Date().toISOString(),
  };
  await db.insert(adminAuditLog).values(row);
  return row;
}

export async function listAudit(db: Db, limit = 100) {
  return db.select().from(adminAuditLog).orderBy(desc(adminAuditLog.createdAt)).limit(limit);
}

export async function updateAuditForbidden() {
  throw new Error("admin_audit_log is append-only");
}

export async function deleteAuditForbidden() {
  throw new Error("admin_audit_log is append-only");
}
