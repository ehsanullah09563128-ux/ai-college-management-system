/**
 * Idempotent demo seed. Runs automatically the first time the login page is
 * opened on an empty database. Demo password for every account: Password123!
 */
import bcrypt from "bcryptjs";
import { count } from "drizzle-orm";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { db } from "@/db";
import * as s from "@/db/schema";
import { PERMISSION_INFO, ROLE_LABEL, ROLE_PERMS } from "./rbac";
import { ROLES, DEFAULT_UNLOCK_RULE, type Role } from "./types";
import { parseMarkdown } from "./docx";
import { generateFlashcards, generateRevisionNotes, generateTutorNotes, lessonText } from "./ai";
import { UPLOAD_DIR } from "./files";
import { queueEmail } from "./emails";

export const DEMO_PASSWORD = "Password123!";
export const DEMO_REGISTRATION_TOKEN = "PRIYA2026A";

export const DEMO_ACCOUNTS: { email: string; name: string; role: Role }[] = [
  { email: "admin@inspirelondon.ac.uk", name: "Sarah Mitchell", role: "super_admin" },
  { email: "marketing@inspirelondon.ac.uk", name: "Marcus Webb", role: "marketing" },
  { email: "support@inspirelondon.ac.uk", name: "Chloe Evans", role: "customer_support" },
  { email: "admissions@inspirelondon.ac.uk", name: "Olivia Grant", role: "admissions" },
  { email: "content@inspirelondon.ac.uk", name: "Dr. Henry Adams", role: "academic_content" },
  { email: "grader@inspirelondon.ac.uk", name: "Natalie Brooks", role: "grader" },
  { email: "qa@inspirelondon.ac.uk", name: "Imran Siddiqui", role: "quality_assurer" },
  { email: "claims@inspirelondon.ac.uk", name: "Fiona Clarke", role: "claims" },
  { email: "finance@inspirelondon.ac.uk", name: "George Turner", role: "finance" },
  { email: "learner@inspirelondon.ac.uk", name: "Aisha Khan", role: "learner" },
];

const day = 86400000;
const ago = (d: number) => new Date(Date.now() - d * day);
const ahead = (d: number) => new Date(Date.now() + d * day);

const LESSON_1 = `# Title: What is Management?

## Learning Outcome
- Define management and explain its four core functions
- Distinguish between management and leadership

## Assessment Criteria
- 1.1 Explain the four functions of management
- 1.2 Compare management and leadership styles

## Introduction
Every organisation depends on people who coordinate resources to achieve goals. Management is the discipline that makes this coordination possible. In this lesson you will explore what managers actually do and why their work matters.

## Content
Management is the process of planning, organising, leading and controlling resources to achieve organisational objectives. Planning involves setting objectives and deciding the actions required to reach them. Organising means arranging people, tasks and resources into an effective structure.

Leading focuses on motivating and directing employees towards shared goals. Controlling involves monitoring performance and correcting deviations from the plan. Together these four functions form a continuous cycle that managers repeat throughout the year.

Managers operate at different levels. Top managers set strategy, middle managers translate strategy into departmental plans, and first-line managers supervise day-to-day operations.

### Management versus leadership
Management is concerned with systems, processes and efficiency, whereas leadership is concerned with vision, inspiration and change. Effective organisations need both.

| Aspect | Management | Leadership |
|---|---|---|
| Focus | Processes and systems | People and vision |
| Time horizon | Short to medium term | Long term |

## Example
A hospital ward manager creates a weekly rota (planning), assigns nurses to patients (organising), encourages the team during busy shifts (leading) and reviews patient-care metrics (controlling).

## Activity
List three tasks you performed this week. For each one, decide which management function it belongs to: planning, organising, leading or controlling.

## Knowledge Check
1. True or False: Controlling means setting objectives for the year.
Answer: False
Explanation: Setting objectives is part of planning, not controlling.

2. Which function involves motivating employees?
A) Planning
B) Leading
C) Controlling
D) Budgeting
Answer: B

## Case Study
Brightway Logistics grew from 20 to 200 staff in two years. Deadlines were missed because nobody owned scheduling, and morale fell. The new operations director introduced weekly plans, clear team structures, regular coaching and a performance dashboard.

## Reflection
Think of a manager you have worked with. Which of the four functions did they perform best, and how did that affect the team?

## Quiz
1. Which of the following is NOT one of the four functions of management?
A) Planning
B) Organising
C) Marketing
D) Controlling
Answer: C

2. True or False: Leadership is concerned mainly with vision and inspiration.
Answer: True

3. Who typically sets the strategy of an organisation?
A) First-line managers
B) Middle managers
C) Top managers
D) Customers
Answer: C

## Summary
- Management is planning, organising, leading and controlling resources.
- Managers work at top, middle and first-line levels.
- Management and leadership are different but complementary.

## Glossary
- Planning – Setting objectives and deciding how to achieve them.
- Organising – Arranging people and resources into a structure.
- Controlling – Monitoring performance and taking corrective action.

## Additional Reading
Drucker, P. (2007) The Practice of Management. Routledge.

Watch: https://www.youtube.com/watch?v=dQw4w9WgXcQ
`;

const LESSON_2 = `# Title: Motivation and Teams

## Introduction
High-performing teams do not happen by accident. Managers shape motivation through the way they design work, give feedback and recognise achievement.

## Content
Motivation theories explain why people choose to put effort into their work. Maslow suggested that people progress through a hierarchy of needs, from physiological needs to self-actualisation. Herzberg argued that hygiene factors such as pay prevent dissatisfaction, while motivators such as recognition and responsibility create satisfaction.

Tuckman described four stages of team development: forming, storming, norming and performing. Managers who recognise the current stage can adapt their leadership style to help the team progress.

## Example
A call-centre manager introduces monthly recognition awards and rotates team members through coaching roles, which increases engagement and lowers staff turnover.
`;

const LESSON_3 = `# Title: Understanding Markets and Customers

## Introduction
Marketing begins with understanding who your customers are and what they value. Without this insight even excellent products fail to sell.

## Content
Market segmentation divides a broad market into smaller groups of customers who share similar needs. Common bases include demographics, geography, behaviour and lifestyle. Targeting selects the segments that the organisation can serve most profitably, while positioning defines how the product is perceived relative to competitors.

The marketing mix, often called the four Ps, combines product, price, place and promotion. Organisations adjust each element to create a consistent offer for their chosen segment.

## Example
A budget airline segments customers by price sensitivity, positions itself as low cost, and promotes through digital channels with simple online booking.
`;

const LESSON_4 = `# Title: Budgets and Financial Statements

## Introduction
Managers must understand the numbers behind decisions. Budgets and financial statements provide a common language for planning and performance review.

## Content
A budget is a financial plan that forecasts income and expenditure for a future period. Variance analysis compares actual results with the budget to highlight where performance has deviated from the plan. The income statement shows profit over a period, while the balance sheet shows assets, liabilities and equity at a point in time.

Cash flow is distinct from profit because profitable businesses can still run out of cash if customers pay late. Managers therefore monitor working capital carefully.
`;

export async function seed() {
  await mkdir(UPLOAD_DIR, { recursive: true });
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);

  const [college] = await db.insert(s.colleges).values({ name: "Inspire London College", brand: "Inspire" }).returning();
  const [body] = await db.insert(s.awardingBodies).values({ name: "National Awarding Organisation" }).returning();
  const depts = await db.insert(s.departments).values(ROLES.filter((r) => r !== "learner").map((r) => ({ name: ROLE_LABEL[r], slug: r }))).returning();

  await db.insert(s.roles).values(ROLES.map((r) => ({ key: r, name: ROLE_LABEL[r], description: `${ROLE_LABEL[r]} role` })));
  await db.insert(s.permissions).values(Object.entries(PERMISSION_INFO).map(([key, description]) => ({ key, description })));
  await db.insert(s.rolePermissions).values(ROLES.flatMap((r) => ROLE_PERMS[r].map((p) => ({ role: r, permission: p }))));

  const staff = await db.insert(s.users).values(
    DEMO_ACCOUNTS.map((a) => ({
      ...a, passwordHash: hash, status: "active", collegeId: college.id,
      departmentId: depts.find((d) => d.slug === a.role)?.id, lastLoginAt: ago(1),
    })),
  ).returning();
  const by = (r: Role) => staff.find((u) => u.role === r)!;

  const extra = await db.insert(s.users).values([
    { email: "tom.baker@example.com", name: "Tom Baker", role: "learner" as Role, passwordHash: hash, status: "active", collegeId: college.id, lastLoginAt: ago(2) },
    { email: "daniel.okoye@example.com", name: "Daniel Okoye", role: "learner" as Role, passwordHash: hash, status: "active", collegeId: college.id, lastLoginAt: ago(3) },
    { email: "grace.liu@example.com", name: "Grace Liu", role: "learner" as Role, passwordHash: hash, status: "active", collegeId: college.id, lastLoginAt: ago(1) },
    { email: "priya.patel@example.com", name: "Priya Patel", role: "learner" as Role, status: "invited", collegeId: college.id },
    { email: "lena.novak@example.com", name: "Lena Novak", role: "learner" as Role, passwordHash: hash, status: "active", collegeId: college.id, lastLoginAt: ago(60) },
  ]).returning();
  const aisha = by("learner");
  const [tom, daniel, grace, priya, lena] = extra;

  /* Qualification structure */
  const [qual] = await db.insert(s.qualifications).values({
    code: "LVL5-BM", title: "Level 5 Diploma in Business Management", level: "Level 5",
    description: "A professional diploma covering management, marketing and finance for aspiring managers.",
    awardingBodyId: body.id, collegeId: college.id, fee: 3200,
    gradingOutcomes: ["pass", "merit", "distinction", "refer", "fail"], passOutcomes: ["pass", "merit", "distinction"],
  }).returning();

  const unitDefs = [
    { title: "Principles of Management", code: "U1", rule: { ...DEFAULT_UNLOCK_RULE, quizPassed: true }, desc: "Core functions, roles and styles of management." },
    { title: "Marketing Strategy", code: "U2", rule: { ...DEFAULT_UNLOCK_RULE, assignmentPassed: false, assignmentSubmitted: true }, desc: "Segmentation, targeting and the marketing mix." },
    { title: "Finance for Managers", code: "U3", rule: DEFAULT_UNLOCK_RULE, desc: "Budgets, variance analysis and financial statements." },
  ];
  const us = await db.insert(s.units).values(unitDefs.map((u, i) => ({
    qualificationId: qual.id, position: i + 1, code: u.code, title: u.title, description: u.desc, unlockRule: u.rule, credits: 15, estimatedHours: 30,
  }))).returning();

  for (const u of us) {
    const los = await db.insert(s.learningOutcomes).values([
      { unitId: u.id, position: 1, text: `Understand the key concepts of ${u.title.toLowerCase()}` },
      { unitId: u.id, position: 2, text: `Apply ${u.title.toLowerCase()} techniques in a workplace context` },
    ]).returning();
    await db.insert(s.assessmentCriteria).values(los.flatMap((lo, i) => [
      { learningOutcomeId: lo.id, ref: `${u.position}.${i + 1}.1`, text: `Explain the main principles relating to outcome ${i + 1}` },
      { learningOutcomeId: lo.id, ref: `${u.position}.${i + 1}.2`, text: `Evaluate how these principles apply in practice` },
    ]));
  }

  const mkLesson = async (unitId: number, position: number, md: string, status: string) => {
    const p = parseMarkdown(md, "seed.md");
    const text = lessonText(p.steps);
    const [l] = await db.insert(s.lessons).values({
      unitId, position, title: p.title, status, sourceFile: "seed.md", objectives: p.objectives, criteria: p.criteria,
      steps: p.steps, glossary: p.glossary, flashcards: generateFlashcards(text, p.glossary), revisionNotes: generateRevisionNotes(text),
      tutorNotes: generateTutorNotes(p.title, p.steps), estMinutes: p.estMinutes, createdBy: by("academic_content").id,
    }).returning();
    return l;
  };
  const l1 = await mkLesson(us[0].id, 1, LESSON_1, "published");
  const l2 = await mkLesson(us[0].id, 2, LESSON_2, "published");
  const l3 = await mkLesson(us[1].id, 1, LESSON_3, "published");
  const l4 = await mkLesson(us[2].id, 1, LESSON_4, "published");
  await mkLesson(us[2].id, 2, LESSON_2.replace("Motivation and Teams", "Cash Flow Management (draft)"), "draft");
  await mkLesson(us[1].id, 2, LESSON_3.replace("Understanding Markets and Customers", "Digital Marketing Channels"), "in_review");
  const published = [l1, l2, l3, l4];

  const asg = await db.insert(s.assignments).values(us.map((u, i) => ({
    unitId: u.id, title: `${u.title} – Assignment`, deadlineDays: 30 * (i + 1), lateDays: 7, maxMarks: 100,
    brief: `Write a 1,500 word report applying the concepts from "${u.title}" to an organisation of your choice. Include at least three references and use the worksheet to structure your answer.`,
  }))).returning();

  /* Intakes & batches */
  const intakes = await db.insert(s.intakes).values([
    { qualificationId: qual.id, name: "January 2026 Intake", startDate: ago(60) },
    { qualificationId: qual.id, name: "September 2026 Intake", startDate: ahead(120) },
  ]).returning();
  const batches = await db.insert(s.batches).values([
    { intakeId: intakes[0].id, name: "Batch A (Weekday)", capacity: 25 },
    { intakeId: intakes[0].id, name: "Batch B (Evening)", capacity: 25 },
    { intakeId: intakes[1].id, name: "Batch A (Weekday)", capacity: 30 },
  ]).returning();

  /* Enrolments */
  const enrol = async (learnerId: number, startedDaysAgo: number | null, status: string, fee = 3200) => {
    const [e] = await db.insert(s.enrolments).values({
      learnerId, qualificationId: qual.id, intakeId: intakes[0].id, batchId: batches[0].id, fee, createdBy: by("admissions").id,
      status, registrationStatus: startedDaysAgo === null ? "pending" : "completed", startedAt: startedDaysAgo === null ? null : ago(startedDaysAgo),
      createdAt: ago((startedDaysAgo ?? 1) + 2),
    }).returning();
    return e;
  };
  const eA = await enrol(aisha.id, 20, "active");
  const eT = await enrol(tom.id, 28, "active");
  const eD = await enrol(daniel.id, 35, "active");
  const eG = await enrol(grace.id, 80, "active");
  const eP = await enrol(priya.id, null, "pending");
  const eL = await enrol(lena.id, 70, "active");

  await db.insert(s.registrationTokens).values({ token: DEMO_REGISTRATION_TOKEN, userId: priya.id, enrolmentId: eP.id, expiresAt: ahead(7) });

  /* Progress */
  const done = (learnerId: number, lessons: { id: number }[]) =>
    db.insert(s.lessonProgress).values(lessons.map((l) => ({ learnerId, lessonId: l.id, currentStep: 9, completed: true, quizScore: 100, quizPassed: true, completedAt: ago(5) })));
  await done(aisha.id, [l1]);
  await db.insert(s.lessonProgress).values({ learnerId: aisha.id, lessonId: l2.id, currentStep: 2, responses: {} });
  await done(tom.id, [l1, l2]);
  await done(daniel.id, [l1, l2]);
  await done(grace.id, published);
  await done(lena.id, [l1]);

  /* Submissions */
  await writeFile(path.join(/*turbopackIgnore: true*/ UPLOAD_DIR, "seed-submission.txt"), "Sample learner submission (demo seed file).\n\nThis report applies the management functions to a case organisation.");
  const [doc] = await db.insert(s.documents).values({ ownerId: tom.id, filename: "assignment-draft.txt", mime: "text/plain", size: 120, path: "seed-submission.txt", kind: "submission" }).returning();
  const sub = (learnerId: number, enrolmentId: number, a: number, status: string, at: Date, version = 1) =>
    db.insert(s.submissions).values({ learnerId, enrolmentId, assignmentId: asg[a].id, documentId: doc.id, status, submittedAt: at, version, comment: "Please find my work attached." }).returning().then((r) => r[0]);
  await sub(tom.id, eT.id, 0, "submitted", ago(3));
  const dSub = await sub(daniel.id, eD.id, 0, "graded", ago(6));
  await db.insert(s.grades).values({ submissionId: dSub.id, graderId: by("grader").id, outcome: "refer", marks: 42, feedback: "Good structure, but you need to evidence each management function with a specific example and add references (criteria 1.1.2 and 1.2.2).", resubmitDueAt: ahead(12), gradedAt: ago(2) });
  for (let i = 0; i < 3; i++) {
    const g = await sub(grace.id, eG.id, i, "graded", ago(40 - i * 10));
    await db.insert(s.grades).values({ submissionId: g.id, graderId: by("grader").id, outcome: i === 1 ? "merit" : "pass", marks: 68 + i * 5, feedback: "Well argued and clearly referenced. Excellent use of examples.", gradedAt: ago(35 - i * 10), qaStatus: i === 0 ? "verified" : "none", qaBy: i === 0 ? by("quality_assurer").id : null });
  }
  const [app] = await db.insert(s.certificateApplications).values({ enrolmentId: eG.id, learnerId: grace.id, status: "applied", appliedAt: ago(1) }).returning();
  void app;

  /* Payments */
  const pay = (e: typeof eA, learnerId: number, amount: number, status: string, paidAgo?: number) =>
    db.insert(s.payments).values({ enrolmentId: e.id, learnerId, amount, status, method: status === "paid" ? "card" : null, reference: status === "paid" ? `PAY-${e.id}${amount}` : null, dueAt: status === "paid" ? ago((paidAgo ?? 0) + 2) : ahead(10), paidAt: status === "paid" ? ago(paidAgo ?? 0) : null }).returning();
  await pay(eA, aisha.id, 1600, "paid", 20); await pay(eA, aisha.id, 1600, "due");
  await pay(eT, tom.id, 3200, "paid", 28); await pay(eD, daniel.id, 3200, "paid", 35);
  await pay(eG, grace.id, 3200, "paid", 80); await pay(eP, priya.id, 3200, "due"); await pay(eL, lena.id, 1600, "paid", 70);
  await pay(eL, lena.id, 1600, "overdue");

  /* CRM */
  const crm = by("customer_support");
  const leadRows = await db.insert(s.leads).values([
    { name: "James Carter", email: "james.carter@example.com", phone: "07700 900111", source: "google_ads", campaign: "Diploma Brand", status: "new", qualificationId: qual.id, createdBy: crm.id, assignedTo: crm.id },
    { name: "Emily Stone", email: "emily.stone@example.com", phone: "07700 900112", source: "meta_ads", campaign: "Spring Lookalike", status: "contacted", qualificationId: qual.id, createdBy: crm.id, assignedTo: crm.id },
    { name: "Hassan Ali", email: "hassan.ali@example.com", source: "referral", referrer: "Aisha Khan", status: "interested", qualificationId: qual.id, createdBy: crm.id, assignedTo: crm.id },
    { name: "Mia Thompson", email: "mia.t@example.com", source: "website", status: "admission_requested", qualificationId: qual.id, createdBy: crm.id, assignedTo: crm.id, forwardedAt: ago(1) },
    { name: "Priya Patel", email: priya.email, source: "google_ads", campaign: "Diploma Brand", status: "registered", qualificationId: qual.id, createdBy: crm.id, learnerId: priya.id },
    { name: "Aisha Khan", email: aisha.email, source: "meta_ads", status: "enrolled", qualificationId: qual.id, createdBy: crm.id, learnerId: aisha.id },
    { name: "Tom Baker", email: tom.email, source: "google_ads", status: "enrolled", qualificationId: qual.id, createdBy: crm.id, learnerId: tom.id },
    { name: "Oscar Reid", email: "oscar.reid@example.com", source: "walk_in", status: "lost", createdBy: crm.id },
    { name: "Zara Hussain", email: "zara.h@example.com", source: "meta_ads", campaign: "Spring Lookalike", status: "new", createdBy: crm.id, assignedTo: crm.id },
  ]).returning();
  await db.insert(s.leadContacts).values([
    { leadId: leadRows[1].id, channel: "call", summary: "Called to discuss entry requirements. Interested in evening batch.", byUserId: crm.id, createdAt: ago(2) },
    { leadId: leadRows[2].id, channel: "email", summary: "Sent prospectus and fee breakdown.", byUserId: crm.id, createdAt: ago(3) },
    { leadId: leadRows[3].id, channel: "system", summary: "Forwarded to Admissions.", byUserId: crm.id, createdAt: ago(1) },
  ]);
  await db.insert(s.followups).values([
    { leadId: leadRows[1].id, dueAt: ago(1), note: "Send evening batch timetable", assignedTo: crm.id },
    { leadId: leadRows[2].id, dueAt: ahead(0.2), note: "Call to confirm intake choice", assignedTo: crm.id },
    { leadId: leadRows[0].id, dueAt: ahead(2), note: "First contact call", assignedTo: crm.id },
  ]);

  /* Calendar, announcements, notifications */
  await db.insert(s.calendarEvents).values([
    { title: "Live class: Management in Practice", type: "live_class", startsAt: ahead(3), endsAt: new Date(ahead(3).getTime() + 3600000), audienceRole: "learner", link: "https://meet.example.com/ilc-live", description: "Interactive Q&A with your tutor.", createdBy: by("academic_content").id },
    { title: "Admissions team meeting", type: "meeting", startsAt: ahead(2), audienceRole: "admissions", createdBy: by("admissions").id },
    { title: "Open Day – Inspire London College", type: "event", startsAt: ahead(10), description: "Campus open day for prospective learners.", createdBy: by("super_admin").id },
    { title: "Awarding body submission deadline", type: "certificate", startsAt: ahead(5), audienceRole: "claims", createdBy: by("claims").id },
  ]);
  await db.insert(s.announcements).values([
    { title: "Welcome to the new learning platform", body: "Your lessons are now fully interactive. Work through each unit step-by-step and use the AI Tutor for help with course content.", createdBy: by("super_admin").id },
    { title: "Live class this week", body: "Join our live class on Management in Practice. Check the calendar for the link.", createdBy: by("academic_content").id, qualificationId: qual.id },
  ]);
  const gr = by("grader");
  await db.insert(s.notifications).values([
    { userId: gr.id, title: "New submission to grade", body: "Tom Baker submitted Principles of Management – Assignment", href: "/grading", type: "grading" },
    { userId: by("admissions").id, title: "Registration pending", body: "Priya Patel has not yet completed registration", href: "/admissions", type: "admissions" },
    { userId: by("claims").id, title: "New certificate application", body: "Grace Liu applied for her certificate", href: "/claims", type: "claims" },
    { userId: aisha.id, title: "Welcome to Inspire London College", body: "Your learning portal is unlocked. Start with Unit 1.", href: "/learn", type: "info" },
    { userId: daniel.id, title: "Assignment returned: Refer", body: "Please review feedback and resubmit.", href: `/assignments/${asg[0].id}`, type: "grading" },
  ]);
  await db.insert(s.activities).values([
    { userId: by("admissions").id, type: "admissions", text: "Registered learner Priya Patel", href: "/admissions", createdAt: ago(1) },
    { userId: gr.id, type: "grading", text: "Graded Daniel Okoye – Refer", href: "/grading", createdAt: ago(2) },
    { userId: by("academic_content").id, type: "content", text: "Published lesson “What is Management?”", href: `/content/lessons/${l1.id}`, createdAt: ago(10) },
    { userId: tom.id, type: "learning", text: "Submitted Principles of Management – Assignment", createdAt: ago(3) },
  ]);
  await db.insert(s.auditLogs).values([
    { userId: by("super_admin").id, action: "seed.completed", entity: "system", meta: { note: "Demo data created" } },
    { userId: by("admissions").id, action: "learner.registered", entity: "user", entityId: String(priya.id) },
  ]);
  await queueEmail("welcome", { email: priya.email, id: priya.id }, {
    name: priya.name, qualification: qual.title, link: `${process.env.APP_URL ?? "http://localhost:3000"}/register/${DEMO_REGISTRATION_TOKEN}`, expires: ahead(7).toDateString(),
  });
}

let running: Promise<void> | null = null;
export async function ensureSeeded() {
  try {
    const [{ n }] = await db.select({ n: count() }).from(s.users);
    if (n > 0) return;
    running ??= seed().finally(() => (running = null));
    await running;
  } catch (e) {
    console.error("seed failed", e);
  }
}
