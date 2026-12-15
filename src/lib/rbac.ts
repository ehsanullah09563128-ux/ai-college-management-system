/**
 * Role-Based Access Control. The constant map below is the runtime source of
 * truth and is mirrored into the `roles` / `permissions` tables by the seed so
 * admins can inspect it.
 */
import type { Role } from "./types";

export const ROLE_LABEL: Record<Role, string> = {
  super_admin: "Super Admin",
  marketing: "Marketing",
  customer_support: "Customer Support",
  admissions: "Admissions",
  academic_content: "Academic Content",
  grader: "Grader",
  quality_assurer: "Quality Assurer",
  claims: "Claims Team",
  finance: "Finance",
  learner: "Learner",
};

export const PERMISSION_INFO = {
  "crm.view": "View leads and contact history",
  "crm.manage": "Create / update leads, schedule follow-ups, forward to admissions",
  "crm.analytics": "Marketing & conversion analytics",
  "admissions.manage": "Register learners, issue registration links",
  "learners.view": "View learner records and progress",
  "learners.override": "Override unit locks for a learner",
  "qualifications.manage": "Build qualifications, units, outcomes, assignments",
  "content.view": "View content studio",
  "content.manage": "Upload and edit lessons, use AI tools",
  "content.review": "Review and publish lessons",
  "grading.view": "View grading queue",
  "grading.grade": "Grade submissions",
  "qa.review": "Quality-assure graded work",
  "claims.manage": "Process certificate claims",
  "finance.manage": "Record payments and view revenue",
  "reports.view": "View management reports",
  "admin.users": "Manage staff users and roles",
  "admin.audit": "View audit log",
  "emails.view": "View email outbox",
  "announcements.manage": "Publish announcements",
  "calendar.manage": "Create calendar events",
  "learn.access": "Access learner portal",
} as const;
export type Permission = keyof typeof PERMISSION_INFO;
const ALL = Object.keys(PERMISSION_INFO) as Permission[];

const STAFF_COMMON: Permission[] = ["calendar.manage"];

export const ROLE_PERMS: Record<Role, Permission[]> = {
  super_admin: ALL.filter((p) => p !== "learn.access"),
  marketing: ["crm.view", "crm.manage", "crm.analytics", "reports.view", ...STAFF_COMMON],
  customer_support: ["crm.view", "crm.manage", ...STAFF_COMMON],
  admissions: ["admissions.manage", "learners.view", "crm.view", "announcements.manage", ...STAFF_COMMON],
  academic_content: [
    "content.view", "content.manage", "content.review", "qualifications.manage", "learners.view",
    "announcements.manage", ...STAFF_COMMON,
  ],
  grader: ["grading.view", "grading.grade", ...STAFF_COMMON],
  quality_assurer: ["qa.review", "grading.view", "content.view", "content.review", "reports.view", ...STAFF_COMMON],
  claims: ["claims.manage", "learners.view", ...STAFF_COMMON],
  finance: ["finance.manage", "reports.view", ...STAFF_COMMON],
  learner: ["learn.access"],
};

export const can = (role: Role, perm: Permission) => ROLE_PERMS[role]?.includes(perm) ?? false;

export type NavItem = { href: string; label: string; icon: string; perm?: Permission; group: string };

const NAV: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: "home", group: "Overview" },
  { href: "/learn", label: "My Learning", icon: "book", perm: "learn.access", group: "Learning" },
  { href: "/assignments", label: "Assignments", icon: "file", perm: "learn.access", group: "Learning" },
  { href: "/certificates", label: "Certificate Vault", icon: "award", perm: "learn.access", group: "Learning" },
  { href: "/ai-tutor", label: "AI Tutor", icon: "sparkles", perm: "learn.access", group: "Learning" },
  { href: "/crm", label: "CRM & Leads", icon: "users", perm: "crm.view", group: "Workspace" },
  { href: "/admissions", label: "Admissions", icon: "clipboard", perm: "admissions.manage", group: "Workspace" },
  { href: "/learners", label: "Learners", icon: "graduation", perm: "learners.view", group: "Workspace" },
  { href: "/qualifications", label: "Qualification Builder", icon: "layers", perm: "qualifications.manage", group: "Academic" },
  { href: "/content", label: "Content Studio", icon: "wand", perm: "content.view", group: "Academic" },
  { href: "/grading", label: "Grading Portal", icon: "check", perm: "grading.view", group: "Academic" },
  { href: "/quality", label: "Quality Assurance", icon: "shield", perm: "qa.review", group: "Academic" },
  { href: "/claims", label: "Claims & Certification", icon: "award", perm: "claims.manage", group: "Operations" },
  { href: "/finance", label: "Finance", icon: "pound", perm: "finance.manage", group: "Operations" },
  { href: "/reports", label: "Reports", icon: "chart", perm: "reports.view", group: "Operations" },
  { href: "/calendar", label: "Calendar", icon: "calendar", group: "General" },
  { href: "/announcements", label: "Announcements", icon: "megaphone", group: "General" },
  { href: "/notifications", label: "Notifications", icon: "bell", group: "General" },
  { href: "/emails", label: "Email Outbox", icon: "mail", perm: "emails.view", group: "Administration" },
  { href: "/admin/users", label: "Users", icon: "user-cog", perm: "admin.users", group: "Administration" },
  { href: "/admin/roles", label: "Roles & Permissions", icon: "key", perm: "admin.users", group: "Administration" },
  { href: "/admin/audit", label: "Audit & Activity", icon: "scroll", perm: "admin.audit", group: "Administration" },
];

export const navFor = (role: Role) => NAV.filter((n) => !n.perm || can(role, n.perm));

/** Which report sections each role may see. */
export function reportSections(role: Role): string[] {
  if (role === "super_admin") return ["learners", "academic", "admissions", "marketing", "productivity", "certificates", "revenue"];
  if (role === "marketing") return ["marketing", "admissions"];
  if (role === "finance") return ["revenue", "learners"];
  if (role === "quality_assurer") return ["academic", "productivity", "learners"];
  return [];
}
