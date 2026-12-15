"use server";

import { count, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  assignments, certificateApplications, certificates, enrolments, grades, qualifications, submissions, units, users,
} from "@/db/schema";
import { getOrigin, requirePerm } from "@/lib/auth";
import { queueEmail } from "@/lib/emails";
import { flash } from "@/lib/flash";
import { activity, audit, notifyUser } from "@/lib/notify";
import { getLearnerOverview } from "@/lib/progress";
import { uploadOrFlash } from "@/lib/upload-action";
import { addDays, fmtDate, num, str } from "@/lib/utils";

/* ---------------------------------- Grading ---------------------------------- */
export async function gradeSubmission(fd: FormData) {
  const grader = await requirePerm("grading.grade");
  const subId = Number(fd.get("submissionId"));
  const path = `/grading/${subId}`;
  const [row] = await db
    .select({ s: submissions, a: assignments, u: units, q: qualifications, l: users })
    .from(submissions)
    .innerJoin(assignments, eq(assignments.id, submissions.assignmentId))
    .innerJoin(units, eq(units.id, assignments.unitId))
    .innerJoin(qualifications, eq(qualifications.id, units.qualificationId))
    .innerJoin(users, eq(users.id, submissions.learnerId))
    .where(eq(submissions.id, subId));
  if (!row) flash("/grading", "error", "Submission not found.");
  const outcome = str(fd, "outcome");
  if (!row.q.gradingOutcomes.includes(outcome)) flash(path, "error", "Outcome is not configured for this qualification.");
  const feedback = str(fd, "feedback");
  if (feedback.length < 5) flash(path, "error", "Please provide feedback for the learner.");
  const file = fd.get("annotated");
  const annotated = file instanceof File && file.size > 0 ? await uploadOrFlash(path, file, grader.id, "annotated") : null;
  const marks = fd.get("marks") ? Math.min(row.a.maxMarks, Math.max(0, num(fd, "marks"))) : null;
  const isPass = row.q.passOutcomes.includes(outcome);
  const resubmitDueAt = outcome === "refer" ? addDays(new Date(), Math.min(60, Math.max(1, num(fd, "resubmitDays", 14)))) : null;
  const vals = { graderId: grader.id, outcome, marks, feedback, resubmitDueAt, gradedAt: new Date(), ...(annotated ? { annotatedDocumentId: annotated.id } : {}) };
  await db.insert(grades).values({ submissionId: subId, ...vals }).onConflictDoUpdate({ target: grades.submissionId, set: vals });
  await db.update(submissions).set({ status: "graded" }).where(eq(submissions.id, subId));

  const link = `${await getOrigin()}/assignments/${row.a.id}`;
  const base = { name: row.l.name, assignment: row.a.title, outcome: outcome.toUpperCase(), link };
  if (isPass) await queueEmail("assignment_passed", { email: row.l.email, id: row.l.id }, base);
  else await queueEmail("assignment_returned", { email: row.l.email, id: row.l.id }, { ...base, resubmitDue: resubmitDueAt ? fmtDate(resubmitDueAt) : undefined });
  await notifyUser(row.l.id, {
    title: isPass ? `Assignment passed: ${row.a.title}` : `Assignment returned (${outcome}): ${row.a.title}`,
    body: outcome === "refer" ? `Next unit is locked until you resubmit. Deadline ${fmtDate(resubmitDueAt)}.` : "Read your feedback in the portal.",
    href: `/assignments/${row.a.id}`, type: "grading",
  });
  const ov = await getLearnerOverview(row.l.id);
  if (ov?.completed) await notifyUser(row.l.id, { title: "🎉 Qualification complete — apply for your certificate", href: "/certificates", type: "claims", dedupeKey: `complete:${ov.enrolment.id}`, email: true });
  await audit(grader.id, "submission.graded", "submission", subId, { outcome });
  await activity(grader.id, "grading", `Graded ${row.l.name} – ${outcome}`, path);
  flash("/grading", "ok", `Graded ${row.l.name}: ${outcome}. Learner notified.`);
}

export async function qaReview(fd: FormData) {
  const qa = await requirePerm("qa.review");
  const id = Number(fd.get("gradeId"));
  const status = str(fd, "status");
  if (!["verified", "flagged"].includes(status)) flash("/quality", "error", "Invalid status.");
  const [g] = await db.update(grades).set({ qaStatus: status, qaNote: str(fd, "note") || null, qaBy: qa.id }).where(eq(grades.id, id)).returning();
  if (status === "flagged" && g.graderId) await notifyUser(g.graderId, { title: "QA flagged one of your gradings", body: str(fd, "note") || undefined, href: `/grading/${g.submissionId}`, type: "grading" });
  await audit(qa.id, `qa.${status}`, "grade", id);
  flash("/quality", "ok", `Grading marked ${status}.`);
}

/* ---------------------------------- Claims ---------------------------------- */
export async function advanceClaim(fd: FormData) {
  const staff = await requirePerm("claims.manage");
  const id = Number(fd.get("applicationId"));
  const action = str(fd, "action");
  const next: Record<string, string> = { verify: "verified", send: "awarding_body", approve: "approved", reject: "rejected" };
  if (!next[action]) flash("/claims", "error", "Invalid action.");
  const [app] = await db.update(certificateApplications).set({ status: next[action], notes: str(fd, "notes") || null, updatedAt: new Date() }).where(eq(certificateApplications.id, id)).returning();
  const msg: Record<string, string> = { verify: "Your record has been verified.", send: "Your claim was sent to the awarding body.", approve: "The awarding body approved your certificate.", reject: "Your certificate claim needs attention. Please contact the Claims team." };
  await notifyUser(app.learnerId, { title: msg[action], href: "/certificates", type: "claims" });
  await audit(staff.id, `claim.${action}`, "certificate_application", id);
  flash("/claims", "ok", `Claim updated: ${next[action].replace("_", " ")}.`);
}

export async function issueCertificate(fd: FormData) {
  const staff = await requirePerm("claims.manage");
  const id = Number(fd.get("applicationId"));
  const [row] = await db
    .select({ a: certificateApplications, e: enrolments, u: users, q: qualifications })
    .from(certificateApplications)
    .innerJoin(enrolments, eq(enrolments.id, certificateApplications.enrolmentId))
    .innerJoin(users, eq(users.id, certificateApplications.learnerId))
    .innerJoin(qualifications, eq(qualifications.id, enrolments.qualificationId))
    .where(eq(certificateApplications.id, id));
  if (row.a.status !== "approved") flash("/claims", "error", "The awarding body must approve the claim before a certificate is issued.");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) flash("/claims", "error", "Upload the certificate file (PDF).");
  const doc = await uploadOrFlash("/claims", file as File, row.u.id, "certificate", ["pdf", "png", "jpg", "jpeg"]);
  const [{ n }] = await db.select({ n: count() }).from(certificates);
  const certificateNo = `ILC-${new Date().getFullYear()}-${String(n + 1).padStart(5, "0")}`;
  await db.insert(certificates).values({ applicationId: id, learnerId: row.u.id, qualificationId: row.q.id, certificateNo, documentId: doc.id });
  await db.update(certificateApplications).set({ status: "issued", updatedAt: new Date() }).where(eq(certificateApplications.id, id));
  await db.update(enrolments).set({ status: "completed", completedAt: new Date() }).where(eq(enrolments.id, row.e.id));
  await queueEmail("certificate_ready", { email: row.u.email, id: row.u.id }, { name: row.u.name, qualification: row.q.title, certificateNo, link: `${await getOrigin()}/certificates` });
  await notifyUser(row.u.id, { title: "Your certificate is ready", body: `${row.q.title} · ${certificateNo}`, href: "/certificates", type: "claims" });
  await audit(staff.id, "certificate.issued", "certificate", certificateNo);
  flash("/claims", "ok", `Certificate ${certificateNo} issued and learner notified.`);
}
