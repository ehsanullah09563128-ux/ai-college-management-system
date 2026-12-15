import { and, count, eq, gte, inArray } from "drizzle-orm";
import { saveReportSnapshot } from "@/actions/platform";
import { BarCard, LineCard, PieCard } from "@/components/charts";
import { Card, CardTitle, Flash, PageHeader, Stat, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { auditLogs, certificateApplications, enrolments, grades, leads, payments, qualifications, submissions, users } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { reportSections } from "@/lib/rbac";
import { LEAD_SOURCES, LEAD_STATUSES, labelOf } from "@/lib/types";
import { money, pct } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reports" };

export default async function ReportsPage({ searchParams }: { searchParams: SP }) {
  const user = await requirePerm("reports.view");
  const sp = await searchParams;
  const sections = reportSections(user.role);
  const has = (s: string) => sections.includes(s);
  const d30 = new Date(Date.now() - 30 * 86400000);

  const learners = await db.select().from(users).where(eq(users.role, "learner"));
  const active = learners.filter((l) => l.status === "active");
  const activeRecent = active.filter((l) => l.lastLoginAt && l.lastLoginAt >= d30).length;
  const enr = await db.select({ e: enrolments, q: qualifications.code }).from(enrolments).innerJoin(qualifications, eq(qualifications.id, enrolments.qualificationId));
  const completedN = enr.filter((e) => e.e.status === "completed").length;
  const running = enr.filter((e) => ["active", "completed"].includes(e.e.status)).length;
  const gradeRows = await db.select({ g: grades, s: submissions, grader: users.name }).from(grades).innerJoin(submissions, eq(submissions.id, grades.submissionId)).leftJoin(users, eq(users.id, grades.graderId));
  const passes = gradeRows.filter((r) => ["pass", "merit", "distinction"].includes(r.g.outcome)).length;
  const avgHrs = gradeRows.length ? gradeRows.reduce((a, r) => a + (r.g.gradedAt.getTime() - r.s.submittedAt.getTime()) / 3600000, 0) / gradeRows.length : 0;
  const outcomes = Object.entries(gradeRows.reduce<Record<string, number>>((a, r) => ((a[r.g.outcome] = (a[r.g.outcome] ?? 0) + 1), a), {})).map(([name, value]) => ({ name, value }));
  const allLeads = await db.select().from(leads);
  const converted = allLeads.filter((l) => ["registered", "enrolled"].includes(l.status)).length;
  const funnel = LEAD_STATUSES.map((s) => ({ stage: s.label, leads: allLeads.filter((l) => l.status === s.key).length }));
  const bySource = LEAD_SOURCES.map((s) => ({ source: s.label, Leads: allLeads.filter((l) => l.source === s.key).length, Converted: allLeads.filter((l) => l.source === s.key && ["registered", "enrolled"].includes(l.status)).length })).filter((r) => r.Leads);
  const perGrader = Object.entries(gradeRows.reduce<Record<string, number>>((a, r) => ((a[r.grader ?? "?"] = (a[r.grader ?? "?"] ?? 0) + 1), a), {})).map(([name, graded]) => ({ name, graded }));
  const dept = await db.select({ role: users.role, n: count() }).from(auditLogs).innerJoin(users, eq(users.id, auditLogs.userId)).where(and(gte(auditLogs.createdAt, new Date(Date.now() - 90 * 86400000)), inArray(users.role, ["marketing", "customer_support", "admissions", "academic_content", "grader", "quality_assurer", "claims", "finance", "super_admin"]))).groupBy(users.role);
  const certApps = await db.select({ status: certificateApplications.status, n: count() }).from(certificateApplications).groupBy(certificateApplications.status);
  const pays = await db.select().from(payments);
  const paid = pays.filter((p) => p.status === "paid");
  const revenueByMonth = Object.entries(paid.reduce<Record<string, number>>((a, p) => { const k = (p.paidAt ?? p.createdAt).toISOString().slice(0, 7); a[k] = (a[k] ?? 0) + p.amount; return a; }, {})).sort().map(([month, revenue]) => ({ month, revenue }));
  const outstanding = pays.filter((p) => p.status !== "paid").reduce((a, p) => a + p.amount, 0);
  const byQual = [...new Set(enr.map((e) => e.q))].map((q) => ({ qualification: q, Enrolled: enr.filter((e) => e.q === q && e.e.status !== "rejected").length, Completed: enr.filter((e) => e.q === q && e.e.status === "completed").length }));

  const insights: string[] = [];
  const worst = funnel.filter((f) => !["Enrolled", "Lost", "New Lead"].includes(f.stage)).sort((a, b) => b.leads - a.leads)[0];
  if (allLeads.length) insights.push(`Admissions conversion is ${pct(converted, allLeads.length)}%. The largest pipeline stage after intake is “${worst?.stage}” — focus follow-ups there.`);
  const top = [...bySource].sort((a, b) => b.Converted - a.Converted)[0];
  if (top) insights.push(`${top.source} is the top converting channel (${top.Converted} of ${top.Leads} leads).`);
  if (gradeRows.length) insights.push(`Average grading turnaround is ${avgHrs.toFixed(1)} hours with a ${pct(passes, gradeRows.length)}% pass rate.`);
  if (active.length - activeRecent > 0) insights.push(`${active.length - activeRecent} active learner(s) have not logged in for 30 days — consider an engagement campaign.`);
  if (outstanding > 0) insights.push(`${money(outstanding)} in fees is outstanding or overdue.`);

  const snapshot = JSON.stringify({ activeLearners: active.length, completionRate: pct(completedN, running), passRate: pct(passes, gradeRows.length), conversion: pct(converted, allLeads.length), revenue: paid.reduce((a, p) => a + p.amount, 0) });

  return (
    <>
      <PageHeader title="Reports & Analytics" description="Management insight across the learner lifecycle." actions={<form action={saveReportSnapshot} className="flex gap-2"><input type="hidden" name="data" value={snapshot} /><input type="hidden" name="name" value={`Snapshot ${new Date().toLocaleDateString("en-GB")}`} /><SubmitButton variant="secondary">Save snapshot</SubmitButton></form>} />
      <Flash sp={sp} />
      {insights.length > 0 && (
        <Card className="mb-6 border-brand/30 bg-brand/5">
          <CardTitle>✨ AI insights</CardTitle>
          <ul className="list-disc space-y-1 pl-5 text-sm">{insights.map((i) => <li key={i}>{i}</li>)}</ul>
        </Card>
      )}
      {has("learners") && (
        <section className="mb-8"><h2 className="mb-3 text-lg font-semibold">Learners</h2>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Active learners (30d)" value={activeRecent} /><Stat label="Inactive learners" value={active.length - activeRecent} tone={active.length - activeRecent ? "red" : undefined} />
            <Stat label="Completion rate" value={`${pct(completedN, running)}%`} /><Stat label="Total learners" value={learners.length} />
          </div>
          <Card><CardTitle>Qualification completion</CardTitle><BarCard data={byQual} x="qualification" series={[{ key: "Enrolled" }, { key: "Completed" }]} /></Card>
        </section>
      )}
      {has("academic") && (
        <section className="mb-8"><h2 className="mb-3 text-lg font-semibold">Assessment</h2>
          <div className="mb-4 grid gap-3 sm:grid-cols-3"><Stat label="Assignment success rate" value={`${pct(passes, gradeRows.length)}%`} /><Stat label="Average grading time" value={`${avgHrs.toFixed(1)}h`} /><Stat label="Graded submissions" value={gradeRows.length} /></div>
          <Card><CardTitle>Outcome distribution</CardTitle>{outcomes.length ? <PieCard data={outcomes} /> : <p className="text-sm text-muted">No graded work yet.</p>}</Card>
        </section>
      )}
      {(has("admissions") || has("marketing")) && (
        <section className="mb-8"><h2 className="mb-3 text-lg font-semibold">Admissions & marketing</h2>
          <div className="mb-4 grid gap-3 sm:grid-cols-3"><Stat label="Total leads" value={allLeads.length} /><Stat label="Admissions conversion" value={`${pct(converted, allLeads.length)}%`} /><Stat label="Lost leads" value={allLeads.filter((l) => l.status === "lost").length} /></div>
          <div className="grid gap-6 lg:grid-cols-2">
            {has("admissions") && <Card><CardTitle>Pipeline funnel</CardTitle><BarCard data={funnel} x="stage" series={[{ key: "leads" }]} /></Card>}
            {has("marketing") && <Card><CardTitle>Marketing performance by source</CardTitle><BarCard data={bySource} x="source" series={[{ key: "Leads" }, { key: "Converted" }]} /></Card>}
          </div>
        </section>
      )}
      {has("productivity") && (
        <section className="mb-8"><h2 className="mb-3 text-lg font-semibold">Department productivity</h2>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card><CardTitle>Audited actions by department (90 days)</CardTitle><BarCard data={dept.map((d) => ({ department: d.role.replace("_", " "), actions: d.n }))} x="department" series={[{ key: "actions" }]} /></Card>
            <Card><CardTitle>Submissions graded per grader</CardTitle><BarCard data={perGrader} x="name" series={[{ key: "graded" }]} /></Card>
          </div>
        </section>
      )}
      {has("certificates") && (
        <section className="mb-8"><h2 className="mb-3 text-lg font-semibold">Certificates</h2>
          <Card><CardTitle>Applications by status</CardTitle>{certApps.length ? <PieCard data={certApps.map((c) => ({ name: c.status.replace("_", " "), value: c.n }))} /> : <p className="text-sm text-muted">No applications yet.</p>}</Card>
        </section>
      )}
      {has("revenue") && (
        <section className="mb-8"><h2 className="mb-3 text-lg font-semibold">Revenue</h2>
          <div className="mb-4 grid gap-3 sm:grid-cols-3"><Stat label="Collected" value={money(paid.reduce((a, p) => a + p.amount, 0))} tone="green" /><Stat label="Outstanding" value={money(outstanding)} /><Stat label="Overdue payments" value={pays.filter((p) => p.status === "overdue").length} tone="red" /></div>
          <Card><CardTitle>Revenue by month</CardTitle><LineCard data={revenueByMonth} x="month" y="revenue" /></Card>
        </section>
      )}
    </>
  );
}
