"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { announcements, notifications, payments, registrationTokens, reports, users } from "@/db/schema";
import { getOrigin, requirePerm, requireUser } from "@/lib/auth";
import { queueEmail } from "@/lib/emails";
import { flash } from "@/lib/flash";
import { audit, notifyUser } from "@/lib/notify";
import { runReminders } from "@/lib/reminders";
import { ROLES, type Role } from "@/lib/types";
import { addDays, randomCode, str } from "@/lib/utils";

export async function markAllRead() {
  const user = await requireUser();
  await db.update(notifications).set({ read: true }).where(and(eq(notifications.userId, user.id), eq(notifications.read, false)));
  flash("/notifications", "ok", "All notifications marked as read.");
}

export async function markRead(fd: FormData) {
  const user = await requireUser();
  await db.update(notifications).set({ read: true }).where(and(eq(notifications.userId, user.id), eq(notifications.id, Number(fd.get("id")))));
  const href = str(fd, "href");
  redirect(href.startsWith("/") ? href : "/notifications");
}

export async function createAnnouncement(fd: FormData) {
  const user = await requirePerm("announcements.manage");
  const title = str(fd, "title");
  const body = str(fd, "body");
  if (!title || !body) flash("/announcements", "error", "Title and message are required.");
  const [a] = await db.insert(announcements).values({ title, body, createdBy: user.id }).returning();
  const learners = await db.select({ id: users.id }).from(users).where(and(eq(users.role, "learner"), eq(users.status, "active")));
  for (const l of learners) await notifyUser(l.id, { title: `Announcement: ${title}`, body: body.slice(0, 140), href: "/announcements", type: "announcement", dedupeKey: `ann:${a.id}:${l.id}` });
  await audit(user.id, "announcement.created", "announcement", a.id);
  flash("/announcements", "ok", `Published and sent to ${learners.length} learners.`);
}

export async function createStaff(fd: FormData) {
  const admin = await requirePerm("admin.users");
  const role = str(fd, "role") as Role;
  const email = str(fd, "email").toLowerCase();
  const name = str(fd, "name");
  if (!ROLES.includes(role) || role === "learner") flash("/admin/users", "error", "Choose a staff role.");
  if (!name || !/^\S+@\S+\.\S+$/.test(email)) flash("/admin/users", "error", "Valid name and email required.");
  const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (exists) flash("/admin/users", "error", "That email is already registered.");
  const [u] = await db.insert(users).values({ name, email, role, status: "invited" }).returning();
  const token = randomCode(10);
  const expires = addDays(new Date(), 14);
  await db.insert(registrationTokens).values({ token, userId: u.id, expiresAt: expires });
  const link = `${await getOrigin()}/register/${token}`;
  await queueEmail("welcome", { email, id: u.id }, { name, qualification: "the staff workspace", link, expires: expires.toDateString() });
  await audit(admin.id, "user.invited", "user", u.id, { role });
  flash("/admin/users", "ok", `Invitation created for ${name}. Activation link: ${link}`);
}

export async function setUserStatus(fd: FormData) {
  const admin = await requirePerm("admin.users");
  const id = Number(fd.get("id"));
  const status = str(fd, "status");
  if (id === admin.id) flash("/admin/users", "error", "You cannot change your own status.");
  await db.update(users).set({ status }).where(eq(users.id, id));
  await audit(admin.id, `user.${status}`, "user", id);
  flash("/admin/users", "ok", `User ${status === "active" ? "enabled" : "disabled"}.`);
}

export async function recordPayment(fd: FormData) {
  const user = await requirePerm("finance.manage");
  const id = Number(fd.get("paymentId"));
  const [p] = await db.update(payments).set({ status: "paid", paidAt: new Date(), method: str(fd, "method") || "bank_transfer", reference: str(fd, "reference") || `PAY-${id}-${Date.now().toString(36).toUpperCase()}` }).where(eq(payments.id, id)).returning();
  await notifyUser(p.learnerId, { title: "Payment received", body: `Thank you — £${p.amount} received.`, href: "/dashboard", type: "finance" });
  await audit(user.id, "payment.recorded", "payment", id, { amount: p.amount });
  flash("/finance", "ok", "Payment recorded.");
}

export async function triggerReminders() {
  const user = await requirePerm("admin.audit");
  const n = await runReminders(await getOrigin());
  await audit(user.id, "reminders.run", "system", undefined, { sent: n });
  flash("/dashboard", "ok", `Deadline reminders processed — ${n} new reminder(s) sent.`);
}

export async function saveReportSnapshot(fd: FormData) {
  const user = await requirePerm("reports.view");
  await db.insert(reports).values({ name: str(fd, "name") || "Management snapshot", type: "management", data: JSON.parse(str(fd, "data") || "{}"), createdBy: user.id });
  flash("/reports", "ok", "Snapshot saved.");
}
