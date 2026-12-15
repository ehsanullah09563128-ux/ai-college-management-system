"use server";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import { followups, leadContacts, leads } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { flash } from "@/lib/flash";
import { activity, audit, notifyRole } from "@/lib/notify";
import { LEAD_STATUSES, labelOf } from "@/lib/types";
import { str } from "@/lib/utils";
import { redirect } from "next/navigation";

export async function createLead(fd: FormData) {
  const user = await requirePerm("crm.manage");
  const name = str(fd, "name");
  if (!name) flash("/crm", "error", "Name is required.");
  const qid = Number(fd.get("qualificationId"));
  const [lead] = await db.insert(leads).values({
    name, email: str(fd, "email").toLowerCase() || null, phone: str(fd, "phone") || null, source: str(fd, "source") || "website",
    campaign: str(fd, "campaign") || null, referrer: str(fd, "referrer") || null, qualificationId: qid || null, createdBy: user.id, assignedTo: user.id,
  }).returning();
  await db.insert(leadContacts).values({ leadId: lead.id, channel: "system", summary: `Enquiry added via ${lead.source.replace("_", " ")}`, byUserId: user.id });
  await audit(user.id, "lead.created", "lead", lead.id);
  await activity(user.id, "crm", `Added enquiry from ${lead.name}`, `/crm/${lead.id}`);
  redirect(`/crm/${lead.id}?ok=Lead+created`);
}

export async function updateLeadStatus(fd: FormData) {
  const user = await requirePerm("crm.manage");
  const id = Number(fd.get("leadId"));
  const status = str(fd, "status");
  if (!LEAD_STATUSES.some((s) => s.key === status)) flash(`/crm/${id}`, "error", "Invalid status.");
  await db.update(leads).set({ status, updatedAt: new Date() }).where(eq(leads.id, id));
  await db.insert(leadContacts).values({ leadId: id, channel: "system", summary: `Status changed to ${labelOf(LEAD_STATUSES, status)}`, byUserId: user.id });
  await audit(user.id, "lead.status", "lead", id, { status });
  flash(`/crm/${id}`, "ok", "Status updated.");
}

export async function addContact(fd: FormData) {
  const user = await requirePerm("crm.manage");
  const id = Number(fd.get("leadId"));
  const summary = str(fd, "summary");
  if (!summary) flash(`/crm/${id}`, "error", "Please enter a note.");
  await db.insert(leadContacts).values({ leadId: id, channel: str(fd, "channel") || "note", summary, byUserId: user.id });
  await db.update(leads).set({ updatedAt: new Date() }).where(eq(leads.id, id));
  flash(`/crm/${id}`, "ok", "Contact logged.");
}

export async function addFollowup(fd: FormData) {
  const user = await requirePerm("crm.manage");
  const id = Number(fd.get("leadId"));
  const due = new Date(str(fd, "dueAt"));
  if (isNaN(due.getTime())) flash(`/crm/${id}`, "error", "Choose a valid date.");
  await db.insert(followups).values({ leadId: id, dueAt: due, note: str(fd, "note") || null, assignedTo: user.id });
  flash(`/crm/${id}`, "ok", "Follow-up scheduled.");
}

export async function completeFollowup(fd: FormData) {
  await requirePerm("crm.manage");
  const id = Number(fd.get("leadId"));
  await db.update(followups).set({ done: true }).where(eq(followups.id, Number(fd.get("followupId"))));
  flash(id ? `/crm/${id}` : "/crm", "ok", "Follow-up completed.");
}

export async function forwardToAdmissions(fd: FormData) {
  const user = await requirePerm("crm.manage");
  const id = Number(fd.get("leadId"));
  const [lead] = await db.update(leads).set({ status: "admission_requested", forwardedAt: new Date(), updatedAt: new Date() }).where(eq(leads.id, id)).returning();
  await db.insert(leadContacts).values({ leadId: id, channel: "system", summary: "Forwarded to Admissions", byUserId: user.id });
  await notifyRole("admissions", { title: "New admission request", body: `${lead.name} was forwarded by ${user.name}`, href: `/admissions/new?leadId=${id}`, type: "admissions", email: true });
  await audit(user.id, "lead.forwarded", "lead", id);
  flash(`/crm/${id}`, "ok", "Lead forwarded to Admissions.");
}
