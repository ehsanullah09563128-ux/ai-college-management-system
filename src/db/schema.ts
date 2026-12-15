/**
 * Normalised schema for the Inspire London College ERP + LMS.
 * Multi-college / multi-awarding-body ready via `colleges` & `awarding_bodies`.
 */
import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  unique,
} from "drizzle-orm/pg-core";
import type {
  Role,
  Step,
  GlossaryItem,
  Flashcard,
  AiInsights,
  UnlockRule,
  UserProfile,
} from "@/lib/types";

const ts = (n: string) => timestamp(n, { withTimezone: true });
const createdAt = () => ts("created_at").notNull().defaultNow();

/* ----------------------------- Organisation ----------------------------- */
export const colleges = pgTable("colleges", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  brand: text("brand"),
  createdAt: createdAt(),
});

export const awardingBodies = pgTable("awarding_bodies", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

export const departments = pgTable("departments", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
});

/* ------------------------------ Identity/RBAC --------------------------- */
export const roles = pgTable("roles", {
  key: text("key").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
});

export const permissions = pgTable("permissions", {
  key: text("key").primaryKey(),
  description: text("description"),
});

export const rolePermissions = pgTable(
  "role_permissions",
  {
    id: serial("id").primaryKey(),
    role: text("role").notNull(),
    permission: text("permission").notNull(),
  },
  (t) => [unique().on(t.role, t.permission)],
);

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash"),
  role: text("role").$type<Role>().notNull().default("learner"),
  departmentId: integer("department_id").references(() => departments.id),
  collegeId: integer("college_id").references(() => colleges.id),
  status: text("status").notNull().default("invited"), // invited | active | disabled
  phone: text("phone"),
  profile: jsonb("profile").$type<UserProfile>(),
  lastLoginAt: ts("last_login_at"),
  createdAt: createdAt(),
});

export const registrationTokens = pgTable("registration_tokens", {
  id: serial("id").primaryKey(),
  token: text("token").notNull().unique(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  enrolmentId: integer("enrolment_id"),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  createdAt: createdAt(),
});

export const passwordResets = pgTable("password_resets", {
  id: serial("id").primaryKey(),
  tokenHash: text("token_hash").notNull().unique(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  createdAt: createdAt(),
});

/* ---------------------------------- CRM --------------------------------- */
export const leads = pgTable("leads", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email"),
  phone: text("phone"),
  source: text("source").notNull().default("website"),
  campaign: text("campaign"),
  referrer: text("referrer"),
  qualificationId: integer("qualification_id"),
  status: text("status").notNull().default("new"),
  assignedTo: integer("assigned_to").references(() => users.id),
  createdBy: integer("created_by").references(() => users.id),
  forwardedAt: ts("forwarded_at"),
  learnerId: integer("learner_id").references(() => users.id),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const leadContacts = pgTable("lead_contacts", {
  id: serial("id").primaryKey(),
  leadId: integer("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  channel: text("channel").notNull().default("note"), // call | email | sms | whatsapp | meeting | note | system
  summary: text("summary").notNull(),
  byUserId: integer("by_user_id").references(() => users.id),
  createdAt: createdAt(),
});

export const followups = pgTable("followups", {
  id: serial("id").primaryKey(),
  leadId: integer("lead_id").notNull().references(() => leads.id, { onDelete: "cascade" }),
  dueAt: ts("due_at").notNull(),
  note: text("note"),
  done: boolean("done").notNull().default(false),
  assignedTo: integer("assigned_to").references(() => users.id),
  createdAt: createdAt(),
});

/* ------------------------------ Qualifications -------------------------- */
export const qualifications = pgTable("qualifications", {
  id: serial("id").primaryKey(),
  code: text("code").notNull(),
  title: text("title").notNull(),
  level: text("level"),
  description: text("description"),
  awardingBodyId: integer("awarding_body_id").references(() => awardingBodies.id),
  collegeId: integer("college_id").references(() => colleges.id),
  fee: integer("fee").notNull().default(0),
  gradingOutcomes: jsonb("grading_outcomes").$type<string[]>().notNull().default(["pass", "refer", "fail"]),
  passOutcomes: jsonb("pass_outcomes").$type<string[]>().notNull().default(["pass"]),
  status: text("status").notNull().default("active"),
  createdAt: createdAt(),
});

export const units = pgTable("units", {
  id: serial("id").primaryKey(),
  qualificationId: integer("qualification_id").notNull().references(() => qualifications.id, { onDelete: "cascade" }),
  position: integer("position").notNull().default(1),
  code: text("code"),
  title: text("title").notNull(),
  description: text("description"),
  credits: integer("credits").notNull().default(10),
  estimatedHours: integer("estimated_hours").notNull().default(10),
  unlockRule: jsonb("unlock_rule").$type<UnlockRule>().notNull(),
  createdAt: createdAt(),
});

export const learningOutcomes = pgTable("learning_outcomes", {
  id: serial("id").primaryKey(),
  unitId: integer("unit_id").notNull().references(() => units.id, { onDelete: "cascade" }),
  position: integer("position").notNull().default(1),
  text: text("text").notNull(),
});

export const assessmentCriteria = pgTable("assessment_criteria", {
  id: serial("id").primaryKey(),
  learningOutcomeId: integer("learning_outcome_id").notNull().references(() => learningOutcomes.id, { onDelete: "cascade" }),
  ref: text("ref"),
  text: text("text").notNull(),
});

export const lessons = pgTable("lessons", {
  id: serial("id").primaryKey(),
  unitId: integer("unit_id").notNull().references(() => units.id, { onDelete: "cascade" }),
  position: integer("position").notNull().default(1),
  title: text("title").notNull(),
  status: text("status").notNull().default("draft"), // draft | in_review | published
  sourceFile: text("source_file"),
  objectives: jsonb("objectives").$type<string[]>().notNull().default([]),
  criteria: jsonb("criteria").$type<string[]>().notNull().default([]),
  steps: jsonb("steps").$type<Step[]>().notNull().default([]),
  glossary: jsonb("glossary").$type<GlossaryItem[]>().notNull().default([]),
  flashcards: jsonb("flashcards").$type<Flashcard[]>().notNull().default([]),
  revisionNotes: text("revision_notes"),
  tutorNotes: text("tutor_notes"),
  aiInsights: jsonb("ai_insights").$type<AiInsights>(),
  reviewNotes: text("review_notes"),
  passMark: integer("pass_mark").notNull().default(60),
  estMinutes: integer("est_minutes").notNull().default(20),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: createdAt(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const documents = pgTable("documents", {
  id: serial("id").primaryKey(),
  ownerId: integer("owner_id").references(() => users.id),
  filename: text("filename").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull().default(0),
  path: text("path").notNull(),
  kind: text("kind").notNull().default("other"), // submission | annotated | worksheet | certificate | other
  scanStatus: text("scan_status").notNull().default("clean"),
  createdAt: createdAt(),
});

export const assignments = pgTable("assignments", {
  id: serial("id").primaryKey(),
  unitId: integer("unit_id").notNull().references(() => units.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  brief: text("brief").notNull().default(""),
  worksheetDocId: integer("worksheet_doc_id").references(() => documents.id),
  deadlineDays: integer("deadline_days").notNull().default(30), // days after enrolment start
  lateDays: integer("late_days").notNull().default(7), // grace window after due date
  maxMarks: integer("max_marks").notNull().default(100),
  createdAt: createdAt(),
});

/* ------------------------------ Admissions ------------------------------ */
export const intakes = pgTable("intakes", {
  id: serial("id").primaryKey(),
  qualificationId: integer("qualification_id").notNull().references(() => qualifications.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  startDate: ts("start_date").notNull(),
});

export const batches = pgTable("batches", {
  id: serial("id").primaryKey(),
  intakeId: integer("intake_id").notNull().references(() => intakes.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  capacity: integer("capacity").notNull().default(30),
});

export const enrolments = pgTable("enrolments", {
  id: serial("id").primaryKey(),
  learnerId: integer("learner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  qualificationId: integer("qualification_id").notNull().references(() => qualifications.id),
  intakeId: integer("intake_id").references(() => intakes.id),
  batchId: integer("batch_id").references(() => batches.id),
  leadId: integer("lead_id"),
  registrationStatus: text("registration_status").notNull().default("pending"), // pending | completed | rejected | expired
  status: text("status").notNull().default("pending"), // pending | active | completed | withdrawn | rejected
  fee: integer("fee").notNull().default(0),
  createdBy: integer("created_by").references(() => users.id),
  startedAt: ts("started_at"),
  completedAt: ts("completed_at"),
  createdAt: createdAt(),
});

export const unitOverrides = pgTable(
  "unit_overrides",
  {
    id: serial("id").primaryKey(),
    enrolmentId: integer("enrolment_id").notNull().references(() => enrolments.id, { onDelete: "cascade" }),
    unitId: integer("unit_id").notNull().references(() => units.id, { onDelete: "cascade" }),
    byUserId: integer("by_user_id").references(() => users.id),
    reason: text("reason"),
    createdAt: createdAt(),
  },
  (t) => [unique().on(t.enrolmentId, t.unitId)],
);

/* ------------------------------- Learning ------------------------------- */
export const lessonProgress = pgTable(
  "lesson_progress",
  {
    id: serial("id").primaryKey(),
    learnerId: integer("learner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    lessonId: integer("lesson_id").notNull().references(() => lessons.id, { onDelete: "cascade" }),
    currentStep: integer("current_step").notNull().default(0),
    completed: boolean("completed").notNull().default(false),
    quizScore: integer("quiz_score"),
    quizPassed: boolean("quiz_passed").notNull().default(false),
    responses: jsonb("responses").$type<Record<string, string>>().notNull().default({}),
    completedAt: ts("completed_at"),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [unique().on(t.learnerId, t.lessonId)],
);

export const submissions = pgTable("submissions", {
  id: serial("id").primaryKey(),
  learnerId: integer("learner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  assignmentId: integer("assignment_id").notNull().references(() => assignments.id, { onDelete: "cascade" }),
  enrolmentId: integer("enrolment_id").notNull().references(() => enrolments.id, { onDelete: "cascade" }),
  version: integer("version").notNull().default(1),
  documentId: integer("document_id").references(() => documents.id),
  comment: text("comment"),
  status: text("status").notNull().default("submitted"), // submitted | graded
  isLate: boolean("is_late").notNull().default(false),
  submittedAt: ts("submitted_at").notNull().defaultNow(),
});

export const grades = pgTable("grades", {
  id: serial("id").primaryKey(),
  submissionId: integer("submission_id").notNull().unique().references(() => submissions.id, { onDelete: "cascade" }),
  graderId: integer("grader_id").references(() => users.id),
  outcome: text("outcome").notNull(),
  marks: integer("marks"),
  feedback: text("feedback").notNull().default(""),
  annotatedDocumentId: integer("annotated_document_id").references(() => documents.id),
  resubmitDueAt: ts("resubmit_due_at"),
  qaStatus: text("qa_status").notNull().default("none"), // none | verified | flagged
  qaNote: text("qa_note"),
  qaBy: integer("qa_by").references(() => users.id),
  gradedAt: ts("graded_at").notNull().defaultNow(),
});

export const extensionRequests = pgTable("extension_requests", {
  id: serial("id").primaryKey(),
  learnerId: integer("learner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  assignmentId: integer("assignment_id").notNull().references(() => assignments.id, { onDelete: "cascade" }),
  requestedDays: integer("requested_days").notNull().default(7),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("pending"), // pending | approved | rejected
  newDueAt: ts("new_due_at"),
  decidedBy: integer("decided_by").references(() => users.id),
  createdAt: createdAt(),
});

/* ------------------------------ Certification --------------------------- */
export const certificateApplications = pgTable("certificate_applications", {
  id: serial("id").primaryKey(),
  enrolmentId: integer("enrolment_id").notNull().unique().references(() => enrolments.id, { onDelete: "cascade" }),
  learnerId: integer("learner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("applied"), // applied | verified | awarding_body | issued | rejected
  notes: text("notes"),
  appliedAt: ts("applied_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const certificates = pgTable("certificates", {
  id: serial("id").primaryKey(),
  applicationId: integer("application_id").references(() => certificateApplications.id),
  learnerId: integer("learner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  qualificationId: integer("qualification_id").notNull().references(() => qualifications.id),
  certificateNo: text("certificate_no").notNull().unique(),
  documentId: integer("document_id").references(() => documents.id),
  issuedAt: ts("issued_at").notNull().defaultNow(),
});

/* ----------------------- Communication / Platform ----------------------- */
export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  body: text("body"),
  href: text("href"),
  type: text("type").notNull().default("info"),
  read: boolean("read").notNull().default(false),
  dedupeKey: text("dedupe_key").unique(),
  createdAt: createdAt(),
});

export const emails = pgTable("emails", {
  id: serial("id").primaryKey(),
  toEmail: text("to_email").notNull(),
  toUserId: integer("to_user_id").references(() => users.id, { onDelete: "set null" }),
  template: text("template").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  status: text("status").notNull().default("queued"), // queued | sent | failed
  sentAt: ts("sent_at"),
  createdAt: createdAt(),
});

export const auditLogs = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  entity: text("entity"),
  entityId: text("entity_id"),
  meta: jsonb("meta").$type<Record<string, unknown>>(),
  ip: text("ip"),
  createdAt: createdAt(),
});

export const activities = pgTable("activities", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  type: text("type").notNull(),
  text: text("text").notNull(),
  href: text("href"),
  createdAt: createdAt(),
});

export const calendarEvents = pgTable("calendar_events", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  type: text("type").notNull().default("event"), // live_class | meeting | event | certificate | reminder
  startsAt: ts("starts_at").notNull(),
  endsAt: ts("ends_at"),
  description: text("description"),
  link: text("link"),
  audienceRole: text("audience_role"), // null = everyone
  userId: integer("user_id").references(() => users.id, { onDelete: "cascade" }), // personal event
  qualificationId: integer("qualification_id"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: createdAt(),
});

export const announcements = pgTable("announcements", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  qualificationId: integer("qualification_id"),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: createdAt(),
});

export const payments = pgTable("payments", {
  id: serial("id").primaryKey(),
  enrolmentId: integer("enrolment_id").notNull().references(() => enrolments.id, { onDelete: "cascade" }),
  learnerId: integer("learner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  amount: integer("amount").notNull(),
  status: text("status").notNull().default("due"), // due | paid | overdue
  method: text("method"),
  reference: text("reference"),
  dueAt: ts("due_at"),
  paidAt: ts("paid_at"),
  createdAt: createdAt(),
});

export const reports = pgTable("reports", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  type: text("type").notNull(),
  data: jsonb("data").$type<Record<string, unknown>>(),
  createdBy: integer("created_by").references(() => users.id),
  createdAt: createdAt(),
});
