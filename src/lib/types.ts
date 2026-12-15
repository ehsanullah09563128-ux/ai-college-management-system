/**
 * Shared domain types & constants (safe to import from client and server).
 */

export const ROLES = [
  "super_admin",
  "marketing",
  "customer_support",
  "admissions",
  "academic_content",
  "grader",
  "quality_assurer",
  "claims",
  "finance",
  "learner",
] as const;
export type Role = (typeof ROLES)[number];

export const LEAD_STATUSES = [
  { key: "new", label: "New Lead" },
  { key: "contacted", label: "Contacted" },
  { key: "interested", label: "Interested" },
  { key: "admission_requested", label: "Admission Requested" },
  { key: "registered", label: "Registered" },
  { key: "enrolled", label: "Enrolled" },
  { key: "lost", label: "Lost" },
] as const;

export const LEAD_SOURCES = [
  { key: "google_ads", label: "Google Ads" },
  { key: "meta_ads", label: "Meta Ads" },
  { key: "referral", label: "Referral" },
  { key: "website", label: "Website" },
  { key: "walk_in", label: "Walk-in" },
  { key: "other", label: "Other" },
] as const;

export const labelOf = (list: readonly { key: string; label: string }[], key: string) =>
  list.find((i) => i.key === key)?.label ?? key;

export type StepType =
  | "introduction"
  | "topic"
  | "example"
  | "activity"
  | "knowledge_check"
  | "case_study"
  | "reflection"
  | "quiz"
  | "summary"
  | "additional_reading";

export const STEP_LABEL: Record<StepType, string> = {
  introduction: "Introduction",
  topic: "Topic",
  example: "Example",
  activity: "Interactive Activity",
  knowledge_check: "Knowledge Check",
  case_study: "Case Study",
  reflection: "Reflection",
  quiz: "Quiz",
  summary: "Summary",
  additional_reading: "Additional Reading",
};

export type Question = {
  id: string;
  kind: "mcq" | "tf";
  prompt: string;
  options: string[];
  answer: number;
  explanation?: string;
};

export type Step = {
  id: string;
  type: StepType;
  title: string;
  html?: string;
  questions?: Question[];
};

export type GlossaryItem = { term: string; definition: string };
export type Flashcard = { front: string; back: string };

export type AiInsights = {
  improvements?: string[];
  images?: string[];
  smartArt?: string[];
};

/** Configurable per-unit rule that must be satisfied before the NEXT unit unlocks. */
export type UnlockRule = {
  lecturesCompleted: boolean;
  quizPassed: boolean;
  assignmentSubmitted: boolean;
  assignmentGraded: boolean;
  assignmentPassed: boolean;
};

export const DEFAULT_UNLOCK_RULE: UnlockRule = {
  lecturesCompleted: true,
  quizPassed: false,
  assignmentSubmitted: false,
  assignmentGraded: false,
  assignmentPassed: true,
};

export const UNLOCK_LABELS: Record<keyof UnlockRule, string> = {
  lecturesCompleted: "All lectures completed",
  quizPassed: "Lesson quizzes passed",
  assignmentSubmitted: "Assignment submitted",
  assignmentGraded: "Assignment graded",
  assignmentPassed: "Assignment passed",
};

export type UserProfile = {
  dob?: string;
  address?: string;
  emergencyContact?: string;
  consentAt?: string;
};
