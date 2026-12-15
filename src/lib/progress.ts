/**
 * Progress & sequential-unlocking engine. Pure data → state computation shared
 * by the learner portal, staff dashboards and server-side guards.
 */
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  assignments, enrolments, extensionRequests, grades, lessonProgress, lessons, qualifications,
  submissions, unitOverrides, units,
} from "@/db/schema";
import { addDays, daysBetween } from "./utils";
import type { UnlockRule } from "./types";

type Unit = typeof units.$inferSelect;
type Lesson = typeof lessons.$inferSelect;
type LessonProgress = typeof lessonProgress.$inferSelect;
type Assignment = typeof assignments.$inferSelect;
type Submission = typeof submissions.$inferSelect;
type Grade = typeof grades.$inferSelect;
export type Enrolment = typeof enrolments.$inferSelect;
export type Qualification = typeof qualifications.$inferSelect;

export type AssignmentStatus = "none" | "not_submitted" | "submitted" | "passed" | "refer" | "failed";

export type UnitState = {
  unit: Unit;
  lessons: { lesson: Lesson; progress?: LessonProgress }[];
  assignment?: Assignment;
  dueAt?: Date;
  lateUntil?: Date;
  latest?: { submission: Submission; grade?: Grade };
  assignmentStatus: AssignmentStatus;
  lessonsDone: number;
  lessonsTotal: number;
  percent: number;
  checks: { key: keyof UnlockRule; label: string; met: boolean }[];
  requirementsMet: boolean;
  locked: boolean;
  overridden: boolean;
  lockReason?: string;
  complete: boolean;
};

export type Overview = {
  enrolment: Enrolment;
  qualification: Qualification;
  units: UnitState[];
  percent: number;
  completed: boolean;
  etaDate: Date | null;
  next?: { href: string; label: string };
};

const CHECK_LABELS: Record<keyof UnlockRule, string> = {
  lecturesCompleted: "Complete all lectures",
  quizPassed: "Pass the lesson quizzes",
  assignmentSubmitted: "Submit the assignment",
  assignmentGraded: "Assignment must be graded",
  assignmentPassed: "Pass the assignment",
};

export async function getLearnerEnrolment(learnerId: number) {
  const [row] = await db
    .select({ enrolment: enrolments, qualification: qualifications })
    .from(enrolments)
    .innerJoin(qualifications, eq(qualifications.id, enrolments.qualificationId))
    .where(and(eq(enrolments.learnerId, learnerId), inArray(enrolments.status, ["active", "completed"])))
    .orderBy(desc(enrolments.createdAt))
    .limit(1);
  return row ?? null;
}

export function lessonHasQuiz(l: Lesson) {
  return l.steps.some((s) => s.type === "quiz" && (s.questions?.length ?? 0) > 0);
}

export async function getOverview(enrolment: Enrolment, qualification: Qualification): Promise<Overview> {
  const learnerId = enrolment.learnerId;
  const unitRows = await db.select().from(units).where(eq(units.qualificationId, qualification.id)).orderBy(asc(units.position));
  const unitIds = unitRows.map((u) => u.id);
  const none = unitIds.length === 0;
  const [lessonRows, assignmentRows, overrides] = none
    ? [[], [], []]
    : await Promise.all([
        db.select().from(lessons).where(and(inArray(lessons.unitId, unitIds), eq(lessons.status, "published"))).orderBy(asc(lessons.position)),
        db.select().from(assignments).where(inArray(assignments.unitId, unitIds)),
        db.select().from(unitOverrides).where(eq(unitOverrides.enrolmentId, enrolment.id)),
      ]);
  const lessonIds = lessonRows.map((l) => l.id);
  const assignmentIds = assignmentRows.map((a) => a.id);
  const [progressRows, subRows, extRows] = await Promise.all([
    lessonIds.length ? db.select().from(lessonProgress).where(and(eq(lessonProgress.learnerId, learnerId), inArray(lessonProgress.lessonId, lessonIds))) : [],
    assignmentIds.length ? db.select().from(submissions).where(and(eq(submissions.learnerId, learnerId), inArray(submissions.assignmentId, assignmentIds))).orderBy(desc(submissions.version)) : [],
    assignmentIds.length ? db.select().from(extensionRequests).where(and(eq(extensionRequests.learnerId, learnerId), eq(extensionRequests.status, "approved"), inArray(extensionRequests.assignmentId, assignmentIds))) : [],
  ]);
  const gradeRows = subRows.length ? await db.select().from(grades).where(inArray(grades.submissionId, subRows.map((s) => s.id))) : [];
  const start = enrolment.startedAt ?? enrolment.createdAt;

  const states: UnitState[] = [];
  unitRows.forEach((unit, idx) => {
    const ls = lessonRows.filter((l) => l.unitId === unit.id).map((lesson) => ({ lesson, progress: progressRows.find((p) => p.lessonId === lesson.id) }));
    const assignment = assignmentRows.find((a) => a.unitId === unit.id);
    const sub = assignment ? subRows.find((s) => s.assignmentId === assignment.id) : undefined; // highest version first
    const grade = sub ? gradeRows.find((g) => g.submissionId === sub.id) : undefined;
    let dueAt: Date | undefined;
    if (assignment) {
      dueAt = addDays(start, assignment.deadlineDays);
      for (const e of extRows.filter((x) => x.assignmentId === assignment.id)) if (e.newDueAt && e.newDueAt > dueAt) dueAt = e.newDueAt;
    }
    const passOutcomes = qualification.passOutcomes;
    let assignmentStatus: AssignmentStatus = !assignment ? "none" : !sub ? "not_submitted" : !grade ? "submitted" : passOutcomes.includes(grade.outcome) ? "passed" : grade.outcome === "refer" ? "refer" : "failed";
    if (assignment && sub && sub.status === "submitted" && !grade) assignmentStatus = "submitted";
    const lessonsDone = ls.filter((x) => x.progress?.completed).length;
    const rule = unit.unlockRule;
    const anySub = !!sub;
    const metMap: Record<keyof UnlockRule, boolean> = {
      lecturesCompleted: lessonsDone === ls.length,
      quizPassed: ls.every((x) => !lessonHasQuiz(x.lesson) || x.progress?.quizPassed),
      assignmentSubmitted: !assignment || anySub,
      assignmentGraded: !assignment || !!grade,
      assignmentPassed: !assignment || assignmentStatus === "passed",
    };
    const checks = (Object.keys(rule) as (keyof UnlockRule)[]).filter((k) => rule[k]).map((key) => ({ key, label: CHECK_LABELS[key], met: metMap[key] }));
    const referLock = assignmentStatus === "refer" || assignmentStatus === "failed";
    const requirementsMet = checks.every((c) => c.met) && !referLock;
    const total = ls.length + (assignment ? 1 : 0);
    const done = lessonsDone + (assignmentStatus === "passed" ? 1 : 0);

    const prev = states[idx - 1];
    const overridden = overrides.some((o) => o.unitId === unit.id);
    let locked = false;
    let lockReason: string | undefined;
    if (prev && !overridden && !prev.requirementsMet) {
      locked = true;
      lockReason = prev.assignmentStatus === "refer" ? `Unit ${idx} was referred — resubmit and pass the assignment to unlock this unit.` : prev.assignmentStatus === "failed" ? `Unit ${idx} assignment was not passed — contact your tutor.` : `Complete Unit ${idx}: ${prev.checks.filter((c) => !c.met).map((c) => c.label.toLowerCase()).join(", ")}.`;
    }
    states.push({
      unit, lessons: ls, assignment, dueAt, lateUntil: dueAt && assignment ? addDays(dueAt, assignment.lateDays) : undefined,
      latest: sub ? { submission: sub, grade } : undefined, assignmentStatus, lessonsDone, lessonsTotal: ls.length,
      percent: total ? Math.round((done / total) * 100) : 0, checks, requirementsMet, locked, overridden, lockReason,
      complete: done === total && total > 0,
    });
  });

  const totals = states.reduce((a, s) => ({ done: a.done + Math.round((s.percent / 100) * (s.lessonsTotal + (s.assignment ? 1 : 0))), all: a.all + s.lessonsTotal + (s.assignment ? 1 : 0) }), { done: 0, all: 0 });
  const percent = totals.all ? Math.round((totals.done / totals.all) * 100) : 0;
  const completed = states.length > 0 && states.every((s) => s.complete);
  let etaDate: Date | null = null;
  if (totals.done > 0 && totals.done < totals.all) {
    const elapsed = Math.max(1, daysBetween(start, new Date()));
    etaDate = addDays(new Date(), Math.ceil((elapsed / totals.done) * (totals.all - totals.done)));
  }

  let next: Overview["next"];
  for (const s of states) {
    if (s.locked) break;
    const nl = s.lessons.find((x) => !x.progress?.completed);
    if (nl) { next = { href: `/learn/lesson/${nl.lesson.id}`, label: nl.lesson.title }; break; }
    if (s.assignment && (s.assignmentStatus === "not_submitted" || s.assignmentStatus === "refer")) { next = { href: `/assignments/${s.assignment.id}`, label: s.assignment.title }; break; }
    if (!s.requirementsMet) break;
  }
  return { enrolment, qualification, units: states, percent, completed, etaDate, next };
}

export async function getLearnerOverview(learnerId: number) {
  const row = await getLearnerEnrolment(learnerId);
  return row ? getOverview(row.enrolment, row.qualification) : null;
}

/** Can the learner open this unit? (used by lesson & assignment guards) */
export async function unitAccess(learnerId: number, unitId: number) {
  const ov = await getLearnerOverview(learnerId);
  const us = ov?.units.find((u) => u.unit.id === unitId);
  return { ov, us, allowed: !!us && !us.locked };
}

