/** Notifications, audit trail and activity feed helpers (used by every module). */
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { notifications, users, auditLogs, activities } from "@/db/schema";
import { queueEmail } from "./emails";
import type { Role } from "./types";

export type NotifyInput = {
  title: string;
  body?: string;
  href?: string;
  type?: string;
  dedupeKey?: string;
  /** also send a generic email copy */
  email?: boolean;
};

export async function notifyUser(userId: number, n: NotifyInput) {
  const inserted = await db
    .insert(notifications)
    .values({ userId, title: n.title, body: n.body, href: n.href, type: n.type ?? "info", dedupeKey: n.dedupeKey })
    .onConflictDoNothing()
    .returning({ id: notifications.id });
  if (inserted.length && n.email) {
    const [u] = await db.select({ email: users.email, name: users.name }).from(users).where(eq(users.id, userId));
    if (u) await queueEmail("generic", { email: u.email, id: userId }, { name: u.name, subject: n.title, message: n.body ?? n.title });
  }
  return inserted.length > 0;
}

export async function notifyRole(role: Role, n: NotifyInput) {
  const staff = await db.select({ id: users.id }).from(users).where(and(eq(users.role, role), eq(users.status, "active")));
  for (const s of staff) await notifyUser(s.id, n.dedupeKey ? { ...n, dedupeKey: `${n.dedupeKey}:${s.id}` } : n);
}

export async function audit(userId: number | null, action: string, entity?: string, entityId?: string | number, meta?: Record<string, unknown>, ip?: string) {
  await db.insert(auditLogs).values({ userId, action, entity, entityId: entityId?.toString(), meta, ip });
}

export async function activity(userId: number | null, type: string, text: string, href?: string) {
  await db.insert(activities).values({ userId, type, text, href });
}
