/** Department dashboards — one server component per role. */
import Link from "next/link";
import { and, asc, count, desc, eq, gte, inArray, or, isNull } from "drizzle-orm";
import { triggerReminders } from "@/actions/platform";
import { Ring, FadeIn } from "@/components/motion";
import { SubmitButton } from "@/components/submit-button";
import { Badge, Card, CardTitle, EmptyState, LinkButton, ProgressBar, Stat, StatusBadge } from "@/components/ui";
import { db } from "@/db";
import {
  activities, announcements, auditLogs, calendarEvents, certificateApplications, certificates, enrolments, extensionRequests,
  followups, grades, leads, lessons, payments, qualifications, submissions, users, assignments,
} from "@/db/schema";
import type { SessionUser } from "@/lib/auth";
import { getLearnerOverview } from "@/lib/progress";
import { LEAD_SOURCES, labelOf } from "@/lib/types";
import { fmtDate, money, pct, relTime } from "@/lib/utils";

const startOfDay = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const n = async (q: PromiseLike<{ n: number }[]>) => (await q)[0]?.n ?? 0;

function Grid({ children }: { children: React.ReactNode }) {
  return <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{children}</div>;
}

async function ActivityFeed({ types, limit = 6 }: { types?: string[]; limit?: number }) {
  const rows = await db.select().from(activities).where(types ? inArray(activities.type, types) : undefined).orderBy(desc(activities.createdAt)).limit(limit);
  return (
    <Card>
      <CardTitle>Recent activity</CardTitle>
      {!rows.length ? <EmptyState>No activity yet.</EmptyState> : <ul className="space-y-2 text-sm">{rows.map((a) => <li key={a.id} className="flex justify-between gap-3"><span>{a.href ? <Link className="hover:underline" href={a.href}>{a.text}</Link> : a.text}</span><span className="shrink-0 text-muted">{relTime(a.createdAt)}</span></li>)}</ul>}
    </Card>
  );
}

export async function LearnerDashboard({ user }: { user: SessionUser }) {
  const ov = await getLearnerOverview(user.id);
  const now = new Date();
  const ann = await db.select().from(announcements).orderBy(desc(announcements.createdAt)).limit(3);
  const events = await db.select().from(calendarEvents).where(and(gte(calendarEvents.startsAt, now), or(isNull(calendarEvents.audienceRole), eq(calendarEvents.audienceRole, "learner")))).orderBy(asc(calendarEvents.startsAt)).limit(4);
  const mySubs = await db.select({ s: submissions }).from(submissions).where(eq(submissions.learnerId, user.id));
  const feedback = mySubs.length ? await db.select({ g: grades, a: assignments }).from(grades).innerJoin(submissions, eq(submissions.id, grades.submissionId)).innerJoin(assignments, eq(assignments.id, submissions.assignmentId)).where(eq(submissions.learnerId, user.id)).orderBy(desc(grades.gradedAt)).limit(3) : [];
  const certs = await db.select().from(certificates).where(eq(certificates.learnerId, user.id));
  if (!ov) return <EmptyState>You are not enrolled on a qualification yet.</EmptyState>;
  const deadlines = ov.units.filter((u) => u.assignment && !u.locked && ["not_submitted", "refer"].includes(u.assignmentStatus)).sort((a, b) => (a.dueAt?.getTime() ?? 0) - (b.dueAt?.getTime() ?? 0));
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <FadeIn className="lg:col-span-2">
        <Card className="h-full bg-gradient-to-br from-brand/10 to-transparent">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand">Continue learning</p>
          <h2 className="mt-1 text-xl font-semibold">{ov.qualification.title}</h2>
          <div className="mt-4 flex flex-wrap items-center gap-6">
            <Ring value={ov.percent} />
            <div className="min-w-48 flex-1">
              {ov.next ? <><p className="text-sm text-muted">Up next</p><p className="font-medium">{ov.next.label}</p><LinkButton className="mt-3" href={ov.next.href}>Resume →</LinkButton></> : ov.completed ? <><p className="font-medium">You completed every unit 🎉</p><LinkButton className="mt-3" href="/certificates">Apply for certificate</LinkButton></> : <p className="text-sm text-muted">Nothing available right now — check the locked units for requirements.</p>}
              {ov.etaDate && <p className="mt-3 text-xs text-muted">Estimated completion {fmtDate(ov.etaDate)}</p>}
            </div>
          </div>
        </Card>
      </FadeIn>
      <FadeIn delay={0.05}>
        <Card className="h-full">
          <CardTitle action={<Link className="text-sm text-brand" href="/assignments">All</Link>}>Upcoming deadlines</CardTitle>
          {!deadlines.length ? <EmptyState>No deadlines pending.</EmptyState> : <ul className="space-y-3 text-sm">{deadlines.map((u) => { const due = u.assignmentStatus === "refer" ? u.latest?.grade?.resubmitDueAt ?? u.dueAt : u.dueAt; return <li key={u.unit.id}><Link className="font-medium hover:underline" href={`/assignments/${u.assignment!.id}`}>{u.assignment!.title}</Link><p className="flex items-center gap-2 text-xs text-muted">{fmtDate(due)} {due && due < now && <Badge tone="red">overdue</Badge>} {u.assignmentStatus === "refer" && <Badge tone="amber">resubmit</Badge>}</p></li>; })}</ul>}
        </Card>
      </FadeIn>
      <Card className="lg:col-span-2">
        <CardTitle>Unit progress</CardTitle>
        <ul className="space-y-3">{ov.units.map((u) => <li key={u.unit.id} className="text-sm"><div className="flex justify-between"><span>{u.locked ? "🔒 " : ""}{u.unit.code} {u.unit.title}</span><span className="text-muted">{u.locked ? "Locked" : `${u.percent}%`}</span></div><ProgressBar value={u.locked ? 0 : u.percent} className="mt-1" /></li>)}</ul>
      </Card>
      <Card>
        <CardTitle>Feedback</CardTitle>
        {!feedback.length ? <EmptyState>No feedback yet.</EmptyState> : <ul className="space-y-3 text-sm">{feedback.map(({ g, a }) => <li key={g.id}><div className="flex items-center justify-between"><Link href={`/assignments/${a.id}`} className="font-medium hover:underline">{a.title}</Link><StatusBadge status={g.outcome} /></div><p className="line-clamp-2 text-xs text-muted">{g.feedback}</p></li>)}</ul>}
      </Card>
      <Card>
        <CardTitle action={<Link className="text-sm text-brand" href="/announcements">All</Link>}>Announcements</CardTitle>
        <ul className="space-y-3 text-sm">{ann.map((a) => <li key={a.id}><p className="font-medium">{a.title}</p><p className="line-clamp-2 text-xs text-muted">{a.body}</p></li>)}</ul>
      </Card>
      <Card>
        <CardTitle action={<Link className="text-sm text-brand" href="/calendar">Calendar</Link>}>Upcoming events</CardTitle>
        {!events.length ? <EmptyState>Nothing scheduled.</EmptyState> : <ul className="space-y-2 text-sm">{events.map((e) => <li key={e.id} className="flex justify-between gap-2"><span>{e.title}</span><span className="shrink-0 text-muted">{fmtDate(e.startsAt)}</span></li>)}</ul>}
      </Card>
      <Card>
        <CardTitle action={<Link className="text-sm text-brand" href="/certificates">Vault</Link>}>Certificates</CardTitle>
        {certs.length ? <p className="text-sm">{certs.length} certificate(s) available.</p> : <p className="text-sm text-muted">{ov.completed ? "Ready to apply!" : "Complete your qualification to unlock your certificate."}</p>}
      </Card>
    </div>
  );
}

export async function AdmissionsDashboard() {
  const e = await db.select().from(enrolments);
  const qs = await db.select().from(qualifications);
  const today = startOfDay();
  const waiting = await n(db.select({ n: count() }).from(leads).where(eq(leads.status, "admission_requested")));
  return (
    <>
      <Grid>
        <Stat label="Today's registrations" value={e.filter((x) => x.createdAt >= today).length} />
        <Stat label="Pending registrations" value={e.filter((x) => x.registrationStatus === "pending").length} />
        <Stat label="Completed" value={e.filter((x) => x.registrationStatus === "completed").length} tone="green" />
        <Stat label="Awaiting from CRM" value={waiting} hint="Forwarded enquiries" />
      </Grid>
      <div className="grid gap-6 lg:grid-cols-2">
        <ActivityFeed types={["admissions", "registration"]} />
        <Card><CardTitle>Qualification statistics</CardTitle><ul className="space-y-2 text-sm">{qs.map((q) => { const r = e.filter((x) => x.qualificationId === q.id); return <li key={q.id} className="flex justify-between"><span>{q.title}</span><span className="text-muted">{r.length} registered · {r.filter((x) => x.status === "active").length} active</span></li>; })}</ul><LinkButton className="mt-4" href="/admissions/new">＋ Register learner</LinkButton></Card>
      </div>
    </>
  );
}

export async function AcademicDashboard() {
  const ls = await db.select().from(lessons);
  const exts = await n(db.select({ n: count() }).from(extensionRequests).where(eq(extensionRequests.status, "pending")));
  return (
    <>
      <Grid>
        <Stat label="Draft lessons" value={ls.filter((l) => l.status === "draft").length} />
        <Stat label="Published lessons" value={ls.filter((l) => l.status === "published").length} tone="green" />
        <Stat label="Review requests" value={ls.filter((l) => l.status === "in_review").length} />
        <Stat label="Extension requests" value={exts} />
      </Grid>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardTitle action={<Link className="text-sm text-brand" href="/content">Open studio</Link>}>Latest lessons</CardTitle><ul className="space-y-2 text-sm">{ls.slice(-6).reverse().map((l) => <li key={l.id} className="flex justify-between"><Link href={`/content/lessons/${l.id}`} className="hover:underline">{l.title}</Link><StatusBadge status={l.status} /></li>)}</ul></Card>
        <Card><CardTitle>Content statistics</CardTitle><dl className="space-y-2 text-sm"><div className="flex justify-between"><dt className="text-muted">Total interactive steps</dt><dd>{ls.reduce((a, l) => a + l.steps.length, 0)}</dd></div><div className="flex justify-between"><dt className="text-muted">Assessed questions</dt><dd>{ls.reduce((a, l) => a + l.steps.reduce((x, s) => x + (s.questions?.length ?? 0), 0), 0)}</dd></div><div className="flex justify-between"><dt className="text-muted">Glossary terms</dt><dd>{ls.reduce((a, l) => a + l.glossary.length, 0)}</dd></div></dl><LinkButton className="mt-4" href="/content">Upload a Word document</LinkButton></Card>
      </div>
    </>
  );
}

export async function GraderDashboard() {
  const queue = await db.select().from(submissions).where(eq(submissions.status, "submitted"));
  const done = await db.select({ g: grades, s: submissions }).from(grades).innerJoin(submissions, eq(submissions.id, grades.submissionId));
  const week = new Date(Date.now() - 7 * 86400000);
  const avg = done.length ? done.reduce((a, r) => a + (r.g.gradedAt.getTime() - r.s.submittedAt.getTime()) / 3600000, 0) / done.length : 0;
  return (
    <>
      <Grid>
        <Stat label="In queue" value={queue.length} /><Stat label="Late submissions" value={queue.filter((q) => q.isLate).length} tone={queue.some((q) => q.isLate) ? "red" : undefined} />
        <Stat label="Graded this week" value={done.filter((d) => d.g.gradedAt >= week).length} /><Stat label="Avg grading time" value={`${avg.toFixed(1)}h`} />
      </Grid>
      <LinkButton href="/grading">Open grading queue</LinkButton>
      <div className="mt-6"><ActivityFeed types={["grading"]} /></div>
    </>
  );
}

export async function QaDashboard() {
  const gs = await db.select().from(grades);
  const review = await n(db.select({ n: count() }).from(lessons).where(eq(lessons.status, "in_review")));
  return (
    <>
      <Grid><Stat label="Graded submissions" value={gs.length} /><Stat label="QA sampled" value={`${pct(gs.filter((g) => g.qaStatus !== "none").length, gs.length)}%`} /><Stat label="Flagged" value={gs.filter((g) => g.qaStatus === "flagged").length} tone="red" /><Stat label="Lessons awaiting review" value={review} /></Grid>
      <LinkButton href="/quality">Open QA workspace</LinkButton>
      <div className="mt-6"><ActivityFeed types={["grading", "content"]} /></div>
    </>
  );
}

export async function ClaimsDashboard() {
  const apps = await db.select({ a: certificateApplications, u: users }).from(certificateApplications).innerJoin(users, eq(users.id, certificateApplications.learnerId)).orderBy(desc(certificateApplications.appliedAt));
  return (
    <>
      <Grid><Stat label="New applications" value={apps.filter((a) => a.a.status === "applied").length} /><Stat label="In progress" value={apps.filter((a) => ["verified", "awarding_body", "approved"].includes(a.a.status)).length} /><Stat label="Issued" value={apps.filter((a) => a.a.status === "issued").length} tone="green" /><Stat label="Total claims" value={apps.length} /></Grid>
      <Card><CardTitle action={<Link className="text-sm text-brand" href="/claims">Manage</Link>}>Latest claims</CardTitle><ul className="space-y-2 text-sm">{apps.slice(0, 6).map(({ a, u }) => <li key={a.id} className="flex justify-between"><span>{u.name}</span><StatusBadge status={a.status} /></li>)}</ul></Card>
    </>
  );
}

export async function FinanceDashboard() {
  const ps = await db.select({ p: payments, u: users }).from(payments).innerJoin(users, eq(users.id, payments.learnerId)).orderBy(desc(payments.createdAt));
  const paid = ps.filter((p) => p.p.status === "paid");
  return (
    <>
      <Grid><Stat label="Collected" value={money(paid.reduce((a, p) => a + p.p.amount, 0))} tone="green" /><Stat label="Outstanding" value={money(ps.filter((p) => p.p.status !== "paid").reduce((a, p) => a + p.p.amount, 0))} /><Stat label="Overdue" value={ps.filter((p) => p.p.status === "overdue").length} tone="red" /><Stat label="Payments" value={ps.length} /></Grid>
      <Card><CardTitle action={<Link className="text-sm text-brand" href="/finance">Finance</Link>}>Recent payments</CardTitle><ul className="space-y-2 text-sm">{ps.slice(0, 6).map(({ p, u }) => <li key={p.id} className="flex justify-between"><span>{u.name}</span><span>{money(p.amount)} <StatusBadge status={p.status} /></span></li>)}</ul></Card>
    </>
  );
}

export async function CrmDashboard({ user }: { user: SessionUser }) {
  const all = await db.select().from(leads);
  const week = new Date(Date.now() - 7 * 86400000);
  const due = await db.select({ f: followups, l: leads }).from(followups).innerJoin(leads, eq(leads.id, followups.leadId)).where(eq(followups.done, false)).orderBy(asc(followups.dueAt)).limit(6);
  const conv = all.filter((l) => ["registered", "enrolled"].includes(l.status)).length;
  return (
    <>
      <Grid><Stat label="New leads (7d)" value={all.filter((l) => l.createdAt >= week).length} /><Stat label="In pipeline" value={all.filter((l) => !["enrolled", "lost"].includes(l.status)).length} /><Stat label="Follow-ups due" value={due.filter((d) => d.f.dueAt <= new Date()).length} tone="red" /><Stat label="Conversion" value={`${pct(conv, all.length)}%`} /></Grid>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardTitle action={<Link className="text-sm text-brand" href="/crm">CRM</Link>}>Follow-ups</CardTitle>{!due.length ? <EmptyState>All clear.</EmptyState> : <ul className="space-y-2 text-sm">{due.map(({ f, l }) => <li key={f.id} className="flex justify-between"><Link className="hover:underline" href={`/crm/${l.id}`}>{l.name}</Link><span className="text-muted">{fmtDate(f.dueAt)}</span></li>)}</ul>}</Card>
        <Card><CardTitle>{user.role === "marketing" ? "Leads by source" : "Recent enquiries"}</CardTitle><ul className="space-y-2 text-sm">{(user.role === "marketing" ? LEAD_SOURCES.map((s) => ({ k: s.label, v: all.filter((l) => l.source === s.key).length })).filter((x) => x.v) : all.slice(-5).reverse().map((l) => ({ k: l.name, v: labelOf(LEAD_SOURCES, l.source) }))).map((x) => <li key={x.k} className="flex justify-between"><span>{x.k}</span><span className="text-muted">{x.v}</span></li>)}</ul></Card>
      </div>
    </>
  );
}

export async function AdminDashboard() {
  const [{ learners }] = await db.select({ learners: count() }).from(users).where(and(eq(users.role, "learner"), eq(users.status, "active")));
  const queue = await n(db.select({ n: count() }).from(submissions).where(eq(submissions.status, "submitted")));
  const ls = await n(db.select({ n: count() }).from(leads));
  const claims = await n(db.select({ n: count() }).from(certificateApplications).where(eq(certificateApplications.status, "applied")));
  const paid = await db.select().from(payments).where(eq(payments.status, "paid"));
  const audits = await db.select({ a: auditLogs, u: users.name }).from(auditLogs).leftJoin(users, eq(users.id, auditLogs.userId)).orderBy(desc(auditLogs.createdAt)).limit(6);
  return (
    <>
      <Grid><Stat label="Active learners" value={learners} /><Stat label="Total leads" value={ls} /><Stat label="Grading queue" value={queue} /><Stat label="Revenue collected" value={money(paid.reduce((a, p) => a + p.amount, 0))} tone="green" /></Grid>
      <div className="grid gap-6 lg:grid-cols-2">
        <ActivityFeed />
        <Card><CardTitle action={<Link className="text-sm text-brand" href="/admin/audit">Audit log</Link>}>Security audit trail</CardTitle><ul className="space-y-2 text-sm">{audits.map(({ a, u }) => <li key={a.id} className="flex justify-between gap-2"><span><b>{u ?? "system"}</b> · {a.action}</span><span className="text-muted">{relTime(a.createdAt)}</span></li>)}</ul>
          <form action={triggerReminders} className="mt-4"><SubmitButton variant="secondary" size="sm" pendingText="Running…">Run deadline reminders now ({claims} new claims)</SubmitButton></form></Card>
      </div>
    </>
  );
}
