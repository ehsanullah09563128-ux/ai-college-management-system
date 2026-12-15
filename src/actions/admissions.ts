"use server";

import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { batches, enrolments, intakes, leadContacts, leads, payments, qualifications, registrationTokens, unitOverrides, users } from "@/db/schema";
import { getOrigin, requirePerm } from "@/lib/auth";
import { queueEmail } from "@/lib/emails";
import { flash } from "@/lib/flash";
import { activity, audit, notifyUser } from "@/lib/notify";
import { addDays, num, randomCode, str } from "@/lib/utils";

async function issueToken(userId: number, enrolmentId: number | null, days: number) {
  const token = randomCode(10);
  const expiresAt = addDays(new Date(), days);
  await db.update(registrationTokens).set({ expiresAt: new Date() }).where(and(eq(registrationTokens.userId, userId), eq(registrationTokens.enrolmentId, enrolmentId ?? -1)));
  await db.insert(registrationTokens).values({ token, userId, enrolmentId, expiresAt });
  return { token, expiresAt };
}

export async function createLearner(fd: FormData) {
  const staff = await requirePerm("admissions.manage");
  const name = str(fd, "name");
  const email = str(fd, "email").toLowerCase();
  const qualificationId = Number(fd.get("qualificationId"));
  const intakeId = Number(fd.get("intakeId"));
  const batchId = Number(fd.get("batchId"));
  const leadId = Number(fd.get("leadId")) || null;
  const back = `/admissions/new${leadId ? `?leadId=${leadId}` : ""}`;
  if (!name || !/^\S+@\S+\.\S+$/.test(email)) flash(back, "error", "A name and valid email are required.");
  const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (exists) flash(back, "error", "A user with that email already exists.");
  const [intake] = await db.select().from(intakes).where(eq(intakes.id, intakeId));
  const [batch] = await db.select().from(batches).where(eq(batches.id, batchId));
  const [qual] = await db.select().from(qualifications).where(eq(qualifications.id, qualificationId));
  if (!qual || !intake || !batch || intake.qualificationId !== qual.id || batch.intakeId !== intake.id) flash(back, "error", "Choose a matching qualification, intake and batch.");
  const days = Math.min(60, Math.max(1, num(fd, "expiryDays", 7)));
  const fee = num(fd, "fee", qual.fee);

  const [learner] = await db.insert(users).values({ email, name, phone: str(fd, "phone") || null, role: "learner", status: "invited", collegeId: qual.collegeId }).returning();
  const [enr] = await db.insert(enrolments).values({ learnerId: learner.id, qualificationId: qual.id, intakeId, batchId, fee, leadId, createdBy: staff.id }).returning();
  await db.insert(payments).values({ enrolmentId: enr.id, learnerId: learner.id, amount: fee, dueAt: addDays(new Date(), 14) });
  const { token, expiresAt } = await issueToken(learner.id, enr.id, days);
  const link = `${await getOrigin()}/register/${token}`;
  await queueEmail("welcome", { email, id: learner.id }, { name, qualification: qual.title, link, expires: expiresAt.toDateString() });
  if (leadId) {
    await db.update(leads).set({ status: "registered", learnerId: learner.id, updatedAt: new Date() }).where(eq(leads.id, leadId));
    await db.insert(leadContacts).values({ leadId, channel: "system", summary: "Learner registered by Admissions – welcome email sent", byUserId: staff.id });
  }
  await audit(staff.id, "learner.registered", "user", learner.id, { qualification: qual.code });
  await activity(staff.id, "admissions", `Registered learner ${name}`, "/admissions");
  redirect(`/admissions?ok=${encodeURIComponent(`Learner created. Registration link (expires in ${days} days): ${link}`)}`);
}

export async function resendRegistration(fd: FormData) {
  const staff = await requirePerm("admissions.manage");
  const enrId = Number(fd.get("enrolmentId"));
  const [enr] = await db.select().from(enrolments).where(eq(enrolments.id, enrId));
  const [u] = await db.select().from(users).where(eq(users.id, enr.learnerId));
  const [q] = await db.select().from(qualifications).where(eq(qualifications.id, enr.qualificationId));
  const days = Math.min(60, Math.max(1, num(fd, "expiryDays", 7)));
  const { token, expiresAt } = await issueToken(u.id, enr.id, days);
  const link = `${await getOrigin()}/register/${token}`;
  await db.update(enrolments).set({ registrationStatus: "pending", status: "pending" }).where(eq(enrolments.id, enr.id));
  await db.update(users).set({ status: "invited" }).where(and(eq(users.id, u.id), eq(users.status, "disabled")));
  await queueEmail("welcome", { email: u.email, id: u.id }, { name: u.name, qualification: q.title, link, expires: expiresAt.toDateString() });
  await audit(staff.id, "registration.resent", "enrolment", enr.id);
  flash("/admissions", "ok", `New link issued: ${link}`);
}

export async function rejectRegistration(fd: FormData) {
  const staff = await requirePerm("admissions.manage");
  const enrId = Number(fd.get("enrolmentId"));
  const [enr] = await db.update(enrolments).set({ registrationStatus: "rejected", status: "rejected" }).where(eq(enrolments.id, enrId)).returning();
  await db.update(users).set({ status: "disabled" }).where(and(eq(users.id, enr.learnerId), eq(users.status, "invited")));
  await db.update(registrationTokens).set({ expiresAt: new Date() }).where(eq(registrationTokens.enrolmentId, enrId));
  await audit(staff.id, "registration.rejected", "enrolment", enrId);
  flash("/admissions", "ok", "Registration rejected and link revoked.");
}

/** Admin override: unlock a unit for a learner regardless of rules. */
export async function overrideUnit(fd: FormData) {
  const staff = await requirePerm("learners.override");
  const enrolmentId = Number(fd.get("enrolmentId"));
  const unitId = Number(fd.get("unitId"));
  const learnerId = Number(fd.get("learnerId"));
  const remove = fd.get("remove") === "1";
  if (remove) await db.delete(unitOverrides).where(and(eq(unitOverrides.enrolmentId, enrolmentId), eq(unitOverrides.unitId, unitId)));
  else {
    await db.insert(unitOverrides).values({ enrolmentId, unitId, byUserId: staff.id, reason: str(fd, "reason") || "Admin override" }).onConflictDoNothing();
    await notifyUser(learnerId, { title: "A new unit has been unlocked for you", href: "/learn", type: "learning" });
  }
  await audit(staff.id, remove ? "unit.override_removed" : "unit.override", "unit", unitId, { learnerId });
  flash(`/learners/${learnerId}`, "ok", remove ? "Override removed." : "Unit unlocked by admin override.");
}

