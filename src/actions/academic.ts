"use server";

import { eq, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db } from "@/db";
import {
  assessmentCriteria, assignments, awardingBodies, batches, calendarEvents, extensionRequests, intakes,
  learningOutcomes, lessons, qualifications, units,
} from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { flash } from "@/lib/flash";
import { activity, audit, notifyRole, notifyUser } from "@/lib/notify";
import { readUpload, UploadError } from "@/lib/files";
import { uploadOrFlash } from "@/lib/upload-action";
import { parseDocx, parseMarkdown, sortSteps, type ParsedLesson } from "@/lib/docx";
import * as ai from "@/lib/ai";
import { DEFAULT_UNLOCK_RULE, type UnlockRule } from "@/lib/types";
import { addDays, num, str } from "@/lib/utils";

const list = (s: string, fallback: string[]) => {
  const out = s.split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
  return out.length ? out : fallback;
};

/* ----------------------------- Qualification builder ---------------------------- */
export async function createQualification(fd: FormData) {
  const user = await requirePerm("qualifications.manage");
  const title = str(fd, "title");
  const code = str(fd, "code");
  if (!title || !code) flash("/qualifications", "error", "Code and title are required.");
  const bodyName = str(fd, "awardingBody") || "Awarding body";
  let [body] = await db.select().from(awardingBodies).where(eq(awardingBodies.name, bodyName));
  if (!body) [body] = await db.insert(awardingBodies).values({ name: bodyName }).returning();
  const grading = list(str(fd, "gradingOutcomes"), ["pass", "refer", "fail"]);
  const [q] = await db.insert(qualifications).values({
    code, title, level: str(fd, "level") || null, description: str(fd, "description") || null, fee: num(fd, "fee", 0),
    awardingBodyId: body.id, gradingOutcomes: grading, passOutcomes: list(str(fd, "passOutcomes"), ["pass"]).filter((o) => grading.includes(o)),
  }).returning();
  await audit(user.id, "qualification.created", "qualification", q.id);
  redirect(`/qualifications/${q.id}?ok=Qualification+created`);
}

export async function updateQualification(fd: FormData) {
  const user = await requirePerm("qualifications.manage");
  const id = Number(fd.get("id"));
  const grading = list(str(fd, "gradingOutcomes"), ["pass", "refer", "fail"]);
  await db.update(qualifications).set({
    title: str(fd, "title"), code: str(fd, "code"), level: str(fd, "level") || null, description: str(fd, "description") || null, fee: num(fd, "fee", 0),
    gradingOutcomes: grading, passOutcomes: list(str(fd, "passOutcomes"), ["pass"]).filter((o) => grading.includes(o)),
  }).where(eq(qualifications.id, id));
  await audit(user.id, "qualification.updated", "qualification", id);
  flash(`/qualifications/${id}`, "ok", "Qualification saved.");
}

export async function addUnit(fd: FormData) {
  await requirePerm("qualifications.manage");
  const qid = Number(fd.get("qualificationId"));
  const title = str(fd, "title");
  if (!title) flash(`/qualifications/${qid}`, "error", "Unit title required.");
  const [{ max }] = await db.select({ max: sql<number>`coalesce(max(${units.position}),0)` }).from(units).where(eq(units.qualificationId, qid));
  await db.insert(units).values({ qualificationId: qid, position: max + 1, title, code: str(fd, "code") || `U${max + 1}`, description: str(fd, "description") || null, credits: num(fd, "credits", 10), estimatedHours: num(fd, "hours", 10), unlockRule: DEFAULT_UNLOCK_RULE });
  flash(`/qualifications/${qid}`, "ok", "Unit added.");
}

export async function updateUnit(fd: FormData) {
  await requirePerm("qualifications.manage");
  const id = Number(fd.get("unitId"));
  const qid = Number(fd.get("qualificationId"));
  const rule: UnlockRule = {
    lecturesCompleted: fd.get("lecturesCompleted") === "on", quizPassed: fd.get("quizPassed") === "on",
    assignmentSubmitted: fd.get("assignmentSubmitted") === "on", assignmentGraded: fd.get("assignmentGraded") === "on", assignmentPassed: fd.get("assignmentPassed") === "on",
  };
  await db.update(units).set({ title: str(fd, "title"), description: str(fd, "description") || null, credits: num(fd, "credits", 10), estimatedHours: num(fd, "hours", 10), position: num(fd, "position", 1), unlockRule: rule }).where(eq(units.id, id));
  flash(`/qualifications/${qid}`, "ok", "Unit and unlock rules saved.");
}

export async function deleteItem(fd: FormData) {
  const user = await requirePerm("qualifications.manage");
  const kind = str(fd, "kind");
  const id = Number(fd.get("id"));
  const qid = Number(fd.get("qualificationId"));
  if (kind === "unit") await db.delete(units).where(eq(units.id, id));
  if (kind === "outcome") await db.delete(learningOutcomes).where(eq(learningOutcomes.id, id));
  if (kind === "criterion") await db.delete(assessmentCriteria).where(eq(assessmentCriteria.id, id));
  if (kind === "assignment") await db.delete(assignments).where(eq(assignments.id, id));
  await audit(user.id, `${kind}.deleted`, kind, id);
  flash(`/qualifications/${qid}`, "ok", "Deleted.");
}

export async function addOutcome(fd: FormData) {
  await requirePerm("qualifications.manage");
  const qid = Number(fd.get("qualificationId"));
  const unitId = Number(fd.get("unitId"));
  const text = str(fd, "text");
  if (!text) flash(`/qualifications/${qid}`, "error", "Outcome text required.");
  const [{ max }] = await db.select({ max: sql<number>`coalesce(max(${learningOutcomes.position}),0)` }).from(learningOutcomes).where(eq(learningOutcomes.unitId, unitId));
  await db.insert(learningOutcomes).values({ unitId, text, position: max + 1 });
  flash(`/qualifications/${qid}`, "ok", "Learning outcome added.");
}

export async function addCriterion(fd: FormData) {
  await requirePerm("qualifications.manage");
  const qid = Number(fd.get("qualificationId"));
  const text = str(fd, "text");
  if (!text) flash(`/qualifications/${qid}`, "error", "Criterion text required.");
  await db.insert(assessmentCriteria).values({ learningOutcomeId: Number(fd.get("outcomeId")), ref: str(fd, "ref") || null, text });
  flash(`/qualifications/${qid}`, "ok", "Assessment criterion added.");
}

export async function saveAssignment(fd: FormData) {
  const user = await requirePerm("qualifications.manage");
  const qid = Number(fd.get("qualificationId"));
  const unitId = Number(fd.get("unitId"));
  const path = `/qualifications/${qid}`;
  const file = fd.get("worksheet");
  let worksheetDocId: number | undefined;
  if (file instanceof File && file.size > 0) worksheetDocId = (await uploadOrFlash(path, file, user.id, "worksheet")).id;
  const values = { unitId, title: str(fd, "title") || "Assignment", brief: str(fd, "brief"), deadlineDays: num(fd, "deadlineDays", 30), lateDays: num(fd, "lateDays", 7), maxMarks: num(fd, "maxMarks", 100), ...(worksheetDocId ? { worksheetDocId } : {}) };
  const [existing] = await db.select().from(assignments).where(eq(assignments.unitId, unitId));
  if (existing) await db.update(assignments).set(values).where(eq(assignments.id, existing.id));
  else await db.insert(assignments).values(values);
  await audit(user.id, "assignment.saved", "unit", unitId);
  flash(path, "ok", "Assignment saved.");
}

export async function addIntake(fd: FormData) {
  await requirePerm("qualifications.manage");
  const qid = Number(fd.get("qualificationId"));
  const d = new Date(str(fd, "startDate"));
  if (!str(fd, "name") || isNaN(d.getTime())) flash(`/qualifications/${qid}`, "error", "Intake name and start date required.");
  const [i] = await db.insert(intakes).values({ qualificationId: qid, name: str(fd, "name"), startDate: d }).returning();
  await db.insert(batches).values({ intakeId: i.id, name: "Batch A", capacity: 30 });
  flash(`/qualifications/${qid}`, "ok", "Intake created with a default batch.");
}

export async function addBatch(fd: FormData) {
  await requirePerm("qualifications.manage");
  const qid = Number(fd.get("qualificationId"));
  if (!str(fd, "name")) flash(`/qualifications/${qid}`, "error", "Batch name required.");
  await db.insert(batches).values({ intakeId: Number(fd.get("intakeId")), name: str(fd, "name"), capacity: num(fd, "capacity", 30) });
  flash(`/qualifications/${qid}`, "ok", "Batch added.");
}

/* ---------------------------------- Extensions ---------------------------------- */
export async function decideExtension(fd: FormData) {
  const user = await requirePerm("qualifications.manage");
  const id = Number(fd.get("id"));
  const approve = fd.get("decision") === "approve";
  const [req] = await db.select().from(extensionRequests).where(eq(extensionRequests.id, id));
  const newDueAt = approve ? addDays(new Date(Math.max(Date.now(), 0)), req.requestedDays) : null;
  await db.update(extensionRequests).set({ status: approve ? "approved" : "rejected", newDueAt, decidedBy: user.id }).where(eq(extensionRequests.id, id));
  const [a] = await db.select().from(assignments).where(eq(assignments.id, req.assignmentId));
  await notifyUser(req.learnerId, { title: `Extension ${approve ? "approved" : "declined"}: ${a.title}`, body: approve ? `New deadline in ${req.requestedDays} days.` : "Please contact your tutor.", href: `/assignments/${a.id}`, type: "deadline", email: true });
  await audit(user.id, `extension.${approve ? "approved" : "rejected"}`, "extension", id);
  flash("/content", "ok", `Extension ${approve ? "approved" : "declined"}.`);
}

/* ---------------------------------- Content studio ---------------------------------- */
const DOC_SOURCE = ["docx", "md", "txt"];

export async function uploadLesson(fd: FormData) {
  const user = await requirePerm("content.manage");
  const unitId = Number(fd.get("unitId"));
  const replaceId = Number(fd.get("lessonId")) || null;
  const back = replaceId ? `/content/lessons/${replaceId}` : "/content";
  const file = fd.get("file");
  const pasted = str(fd, "markdown");
  let parsed: ParsedLesson;
  let source = "pasted-markdown";
  if (file instanceof File && file.size > 0) {
    let upload;
    try {
      upload = await readUpload(file, DOC_SOURCE);
    } catch (e) {
      if (e instanceof UploadError) flash(back, "error", e.message);
      throw e;
    }
    source = file.name;
    parsed = upload.ext === "docx" ? await parseDocx(upload.buf, file.name) : parseMarkdown(upload.buf.toString("utf8"), file.name);
  } else if (pasted) parsed = parseMarkdown(pasted, "Pasted lesson");
  else return flash(back, "error", "Upload a .docx / .md file or paste Markdown.");

  const text = ai.lessonText(parsed.steps);
  const data = {
    title: parsed.title, sourceFile: source, objectives: parsed.objectives, criteria: parsed.criteria, steps: parsed.steps, glossary: parsed.glossary,
    flashcards: ai.generateFlashcards(text, parsed.glossary), estMinutes: parsed.estMinutes, updatedAt: new Date(),
  };
  let id = replaceId;
  if (replaceId) await db.update(lessons).set({ ...data, status: "draft" }).where(eq(lessons.id, replaceId));
  else {
    const [{ max }] = await db.select({ max: sql<number>`coalesce(max(${lessons.position}),0)` }).from(lessons).where(eq(lessons.unitId, unitId));
    [{ id }] = await db.insert(lessons).values({ ...data, unitId, position: max + 1, createdBy: user.id, revisionNotes: ai.generateRevisionNotes(text), tutorNotes: ai.generateTutorNotes(parsed.title, parsed.steps) }).returning({ id: lessons.id });
  }
  await audit(user.id, "lesson.parsed", "lesson", id!, { source, steps: parsed.steps.length });
  await activity(user.id, "content", `Converted “${parsed.title}” into an interactive lesson`, `/content/lessons/${id}`);
  const warn = parsed.warnings.length ? ` Notes: ${parsed.warnings.join(" ")}` : "";
  redirect(`/content/lessons/${id}?ok=${encodeURIComponent(`Lesson created with ${parsed.steps.length} interactive steps.${warn}`)}`);
}

function upsertStep(steps: import("@/lib/types").Step[], type: import("@/lib/types").StepType, title: string, patch: Partial<import("@/lib/types").Step>, mergeQuestions = false) {
  const existing = steps.find((s) => s.type === type);
  if (existing) {
    if (mergeQuestions && patch.questions) existing.questions = [...(existing.questions ?? []), ...patch.questions];
    else Object.assign(existing, patch);
  } else steps.push({ id: "", type, title, ...patch });
  return sortSteps(steps);
}

export async function runAiTool(fd: FormData) {
  const user = await requirePerm("content.manage");
  const id = Number(fd.get("lessonId"));
  const tool = str(fd, "tool");
  const [l] = await db.select().from(lessons).where(eq(lessons.id, id));
  const back = `/content/lessons/${id}`;
  const text = ai.lessonText(l.steps);
  if (text.length < 120) flash(back, "error", "Not enough lesson content for the AI to work with.");
  const steps = structuredClone(l.steps);
  const patch: Partial<typeof lessons.$inferInsert> = {};
  let msg = "AI result saved.";
  switch (tool) {
    case "mcq": patch.steps = upsertStep(steps, "quiz", "Quiz", { questions: ai.generateMcq(text, 5) }, true); msg = "Added 5 multiple-choice questions to the quiz."; break;
    case "tf": patch.steps = upsertStep(steps, "quiz", "Quiz", { questions: ai.generateTrueFalse(text, 4) }, true); msg = "Added True/False questions to the quiz."; break;
    case "knowledge_check": patch.steps = upsertStep(steps, "knowledge_check", "Knowledge Check", { html: undefined, questions: ai.generateQuiz(text, 3) }); msg = "Knowledge check regenerated."; break;
    case "glossary": patch.glossary = ai.generateGlossary(text, 10); msg = "Glossary generated."; break;
    case "summary": patch.steps = upsertStep(steps, "summary", "Summary", { html: `<ul>${ai.generateSummary(text, 5).map((s) => `<li>${s}</li>`).join("")}</ul>` }); msg = "Summary generated."; break;
    case "flashcards": patch.flashcards = ai.generateFlashcards(text, l.glossary); msg = "Flashcards generated."; break;
    case "objectives": patch.objectives = ai.generateObjectives(text, l.title); msg = "Learning objectives generated."; break;
    case "revision": patch.revisionNotes = ai.generateRevisionNotes(text); msg = "Revision notes generated."; break;
    case "tutor": patch.tutorNotes = ai.generateTutorNotes(l.title, l.steps); msg = "Tutor notes generated."; break;
    case "images": patch.aiInsights = { ...l.aiInsights, images: ai.suggestImages(text) }; msg = "Image suggestions ready."; break;
    case "smartart": patch.aiInsights = { ...l.aiInsights, smartArt: ai.suggestSmartArt(text) }; msg = "SmartArt-equivalent suggestions ready."; break;
    case "improve": patch.aiInsights = { ...l.aiInsights, improvements: ai.improveContent(l) }; msg = "Content improvement suggestions ready."; break;
    default: flash(back, "error", "Unknown AI tool.");
  }
  await db.update(lessons).set({ ...patch, updatedAt: new Date() }).where(eq(lessons.id, id));
  await audit(user.id, `ai.${tool}`, "lesson", id);
  flash(back, "ok", msg);
}

export async function setLessonStatus(fd: FormData) {
  const user = await requirePerm("content.view");
  const id = Number(fd.get("lessonId"));
  const status = str(fd, "status");
  const back = `/content/lessons/${id}`;
  const [l] = await db.select().from(lessons).where(eq(lessons.id, id));
  if (status === "in_review") {
    if (!user.role.match(/academic_content|super_admin/)) flash(back, "error", "Only the content team can request a review.");
    await notifyRole("quality_assurer", { title: "Lesson review requested", body: l.title, href: back, type: "content" });
  } else if (status === "published" || status === "draft") {
    await requirePerm("content.review");
    if (l.createdBy) await notifyUser(l.createdBy, { title: status === "published" ? `Lesson published: ${l.title}` : `Lesson returned: ${l.title}`, body: str(fd, "notes") || undefined, href: back, type: "content" });
  } else flash(back, "error", "Invalid status.");
  await db.update(lessons).set({ status, reviewNotes: str(fd, "notes") || l.reviewNotes, updatedAt: new Date() }).where(eq(lessons.id, id));
  await audit(user.id, `lesson.${status}`, "lesson", id);
  await activity(user.id, "content", `Lesson “${l.title}” → ${status.replace("_", " ")}`, back);
  flash(back, "ok", `Lesson status: ${status.replace("_", " ")}.`);
}

export async function updateLesson(fd: FormData) {
  const user = await requirePerm("content.manage");
  const id = Number(fd.get("lessonId"));
  await db.update(lessons).set({ title: str(fd, "title"), unitId: Number(fd.get("unitId")), passMark: num(fd, "passMark", 60), position: num(fd, "position", 1), updatedAt: new Date() }).where(eq(lessons.id, id));
  await audit(user.id, "lesson.updated", "lesson", id);
  flash(`/content/lessons/${id}`, "ok", "Lesson details saved.");
}

export async function deleteLesson(fd: FormData) {
  const user = await requirePerm("content.manage");
  const id = Number(fd.get("lessonId"));
  await db.delete(lessons).where(eq(lessons.id, id));
  await audit(user.id, "lesson.deleted", "lesson", id);
  flash("/content", "ok", "Lesson deleted.");
}

export async function scheduleLiveClass(fd: FormData) {
  const user = await requirePerm("calendar.manage");
  const d = new Date(str(fd, "startsAt"));
  if (!str(fd, "title") || isNaN(d.getTime())) flash("/calendar", "error", "Title and date are required.");
  await db.insert(calendarEvents).values({ title: str(fd, "title"), type: str(fd, "type") || "event", startsAt: d, description: str(fd, "description") || null, link: str(fd, "link") || null, audienceRole: str(fd, "audience") || null, createdBy: user.id });
  flash("/calendar", "ok", "Event added to the calendar.");
}

