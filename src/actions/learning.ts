"use server";

import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import {
  assignments, certificateApplications, calendarEvents, extensionRequests, lessonProgress, lessons, submissions,
} from "@/db/schema";
import { getOrigin, requireLearner, requireUser } from "@/lib/auth";
import { queueEmail } from "@/lib/emails";
import { flash } from "@/lib/flash";
import { activity, audit, notifyRole, notifyUser } from "@/lib/notify";
import { getLearnerOverview, lessonHasQuiz, unitAccess } from "@/lib/progress";
import { addDays, num, str } from "@/lib/utils";
import { uploadOrFlash } from "@/lib/upload-action";

/* --------------------------------- Lessons --------------------------------- */
async function accessibleLesson(lessonId: number) {
  const user = await requireUser();
  const [lesson] = await db.select().from(lessons).where(eq(lessons.id, lessonId));
  if (!lesson) throw new Error("Lesson not found");
  if (user.role === "learner") {
    const { allowed } = await unitAccess(user.id, lesson.unitId);
    if (!allowed || lesson.status !== "published") throw new Error("This lesson is locked");
  }
  return { user, lesson };
}

export async function saveLessonProgress(lessonId: number, step: number, responses: Record<string, string>) {
  const { user } = await accessibleLesson(lessonId);
  if (user.role !== "learner") return;
  await db.insert(lessonProgress).values({ learnerId: user.id, lessonId, currentStep: step, responses })
    .onConflictDoUpdate({ target: [lessonProgress.learnerId, lessonProgress.lessonId], set: { currentStep: step, responses, updatedAt: new Date() } });
}

export type CheckResult = { results: { id: string; correct: boolean; answer: number; explanation?: string }[]; score: number; passed: boolean };

/** Server-side answer checking — correct answers never reach the browser before submission. */
export async function checkAnswers(lessonId: number, stepId: string, answers: Record<string, number>): Promise<CheckResult> {
  const { user, lesson } = await accessibleLesson(lessonId);
  const step = lesson.steps.find((s) => s.id === stepId);
  const qs = step?.questions ?? [];
  const results = qs.map((q) => ({ id: q.id, correct: answers[q.id] === q.answer, answer: q.answer, explanation: q.explanation }));
  const score = qs.length ? Math.round((results.filter((r) => r.correct).length / qs.length) * 100) : 100;
  const passed = score >= lesson.passMark;
  if (step?.type === "quiz" && user.role === "learner") {
    const [cur] = await db.select().from(lessonProgress).where(and(eq(lessonProgress.learnerId, user.id), eq(lessonProgress.lessonId, lessonId)));
    await db.insert(lessonProgress).values({ learnerId: user.id, lessonId, quizScore: score, quizPassed: passed })
      .onConflictDoUpdate({ target: [lessonProgress.learnerId, lessonProgress.lessonId], set: { quizScore: Math.max(score, cur?.quizScore ?? 0), quizPassed: passed || !!cur?.quizPassed, updatedAt: new Date() } });
  }
  return { results, score, passed };
}

export async function completeLesson(lessonId: number): Promise<{ ok: boolean; error?: string }> {
  const { user, lesson } = await accessibleLesson(lessonId);
  if (user.role !== "learner") return { ok: true };
  const [p] = await db.select().from(lessonProgress).where(and(eq(lessonProgress.learnerId, user.id), eq(lessonProgress.lessonId, lessonId)));
  if (lessonHasQuiz(lesson) && !p?.quizPassed) return { ok: false, error: `You need at least ${lesson.passMark}% in the quiz to complete this lesson.` };
  await db.insert(lessonProgress).values({ learnerId: user.id, lessonId, completed: true, currentStep: lesson.steps.length, completedAt: new Date() })
    .onConflictDoUpdate({ target: [lessonProgress.learnerId, lessonProgress.lessonId], set: { completed: true, currentStep: lesson.steps.length, completedAt: new Date(), updatedAt: new Date() } });
  await activity(user.id, "learning", `${user.name} completed “${lesson.title}”`);
  const ov = await getLearnerOverview(user.id);
  const unlockedNow = ov?.units.find((u) => u.unit.id !== lesson.unitId && !u.locked && u.lessonsDone === 0 && u.unit.position > 1);
  if (unlockedNow && unlockedNow.unit.position > 1) await notifyUser(user.id, { title: `Unit unlocked: ${unlockedNow.unit.title}`, href: `/learn/unit/${unlockedNow.unit.id}`, type: "learning", dedupeKey: `unlock:${unlockedNow.unit.id}:${user.id}` });
  return { ok: true };
}

/* ------------------------------- Assignments ------------------------------- */
export async function submitAssignment(fd: FormData) {
  const user = await requireLearner();
  const assignmentId = Number(fd.get("assignmentId"));
  const path = `/assignments/${assignmentId}`;
  const [asg] = await db.select().from(assignments).where(eq(assignments.id, assignmentId));
  if (!asg) flash("/assignments", "error", "Assignment not found.");
  const ov = await getLearnerOverview(user.id);
  const st = ov?.units.find((u) => u.unit.id === asg.unitId);
  if (!ov || !st || st.locked) flash(path, "error", "This unit is locked.");
  if (st.assignmentStatus !== "not_submitted" && st.assignmentStatus !== "refer") flash(path, "error", "A submission is already awaiting grading or has been completed.");
  const resubmitDue = st.assignmentStatus === "refer" ? st.latest?.grade?.resubmitDueAt : null;
  const due = resubmitDue ?? st.dueAt!;
  const lateUntil = addDays(due, asg.lateDays);
  const now = new Date();
  if (now > lateUntil) flash(path, "error", "The late submission window has closed. Please request an extension.");
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) flash(path, "error", "Please attach your assignment file.");
  const doc = await uploadOrFlash(path, file as File, user.id, "submission", ["pdf", "doc", "docx", "odt", "txt", "pptx", "xlsx", "png", "jpg", "jpeg"]);
  const version = (st.latest?.submission.version ?? 0) + 1;
  const [sub] = await db.insert(submissions).values({ learnerId: user.id, assignmentId, enrolmentId: ov.enrolment.id, version, documentId: doc.id, comment: str(fd, "comment") || null, isLate: now > due }).returning();
  await notifyRole("grader", { title: "New submission in grading queue", body: `${user.name} · ${asg.title} (v${version})${sub.isLate ? " · LATE" : ""}`, href: `/grading/${sub.id}`, type: "grading", email: true });
  await queueEmail("assignment_submitted", { email: user.email, id: user.id }, { name: user.name, assignment: asg.title, version, link: `${await getOrigin()}${path}` });
  await notifyUser(user.id, { title: "Submission received", body: `${asg.title} (version ${version})`, href: path, type: "learning" });
  await audit(user.id, "assignment.submitted", "submission", sub.id, { version });
  await activity(user.id, "learning", `${user.name} submitted ${asg.title} (v${version})`);
  flash(path, "ok", sub.isLate ? "Submitted (marked as late). It has entered the grading queue." : "Submitted successfully. It has entered the grading queue.");
}

export async function requestExtension(fd: FormData) {
  const user = await requireLearner();
  const assignmentId = Number(fd.get("assignmentId"));
  const path = `/assignments/${assignmentId}`;
  const reason = str(fd, "reason");
  if (reason.length < 10) flash(path, "error", "Please explain why you need an extension.");
  const [asg] = await db.select().from(assignments).where(eq(assignments.id, assignmentId));
  await db.insert(extensionRequests).values({ learnerId: user.id, assignmentId, requestedDays: Math.min(60, Math.max(1, num(fd, "days", 7))), reason });
  await notifyRole("academic_content", { title: "Extension request", body: `${user.name} · ${asg.title}`, href: "/content", type: "deadline" });
  flash(path, "ok", "Extension request sent to the academic team.");
}

/* ------------------------------- Certification ------------------------------- */
export async function applyForCertificate() {
  const user = await requireLearner();
  const ov = await getLearnerOverview(user.id);
  if (!ov?.completed) flash("/certificates", "error", "Complete every unit before applying.");
  const [existing] = await db.select().from(certificateApplications).where(eq(certificateApplications.enrolmentId, ov.enrolment.id));
  if (existing) flash("/certificates", "error", "You have already applied.");
  const [app] = await db.insert(certificateApplications).values({ enrolmentId: ov.enrolment.id, learnerId: user.id }).returning();
  await db.insert(calendarEvents).values({ title: `Certificate claim SLA: ${user.name}`, type: "certificate", startsAt: addDays(new Date(), 10), audienceRole: "claims", description: "Verify and submit to awarding body.", createdBy: user.id });
  await notifyRole("claims", { title: "New certificate application", body: `${user.name} applied for ${ov.qualification.title}`, href: `/claims`, type: "claims", email: true });
  await notifyUser(user.id, { title: "Certificate application received", body: "The claims team will verify your record.", href: "/certificates", type: "claims" });
  await audit(user.id, "certificate.applied", "certificate_application", app.id);
  flash("/certificates", "ok", "Application submitted. The Claims team has been notified.");
}

