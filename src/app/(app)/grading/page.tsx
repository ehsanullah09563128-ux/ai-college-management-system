import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { Badge, Card, CardTitle, EmptyState, Flash, LinkButton, PageHeader, Stat, StatusBadge, Table, type SP } from "@/components/ui";
import { db } from "@/db";
import { assignments, grades, qualifications, submissions, units, users } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { fmtDate, relTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Grading Portal" };

export default async function GradingPage({ searchParams }: { searchParams: SP }) {
  await requirePerm("grading.view");
  const sp = await searchParams;
  const base = db
    .select({ s: submissions, a: assignments, u: units, q: qualifications, l: users })
    .from(submissions)
    .innerJoin(assignments, eq(assignments.id, submissions.assignmentId))
    .innerJoin(units, eq(units.id, assignments.unitId))
    .innerJoin(qualifications, eq(qualifications.id, units.qualificationId))
    .innerJoin(users, eq(users.id, submissions.learnerId));
  const queue = await base.where(eq(submissions.status, "submitted")).orderBy(asc(submissions.submittedAt));
  const recent = await db
    .select({ g: grades, s: submissions, a: assignments, l: users })
    .from(grades)
    .innerJoin(submissions, eq(submissions.id, grades.submissionId))
    .innerJoin(assignments, eq(assignments.id, submissions.assignmentId))
    .innerJoin(users, eq(users.id, submissions.learnerId))
    .orderBy(desc(grades.gradedAt))
    .limit(10);
  const avgHrs = recent.length ? recent.reduce((a, r) => a + (r.g.gradedAt.getTime() - r.s.submittedAt.getTime()) / 3600000, 0) / recent.length : 0;
  return (
    <>
      <PageHeader title="Grading Portal" description="Submissions awaiting assessment, oldest first." />
      <Flash sp={sp} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Stat label="In grading queue" value={queue.length} />
        <Stat label="Late submissions" value={queue.filter((q) => q.s.isLate).length} tone={queue.some((q) => q.s.isLate) ? "red" : undefined} />
        <Stat label="Avg grading time (recent)" value={`${avgHrs.toFixed(1)}h`} />
      </div>
      <Card className="mb-6">
        <CardTitle>Grading queue</CardTitle>
        {!queue.length ? <EmptyState>🎉 The queue is empty.</EmptyState> : (
          <Table head={["Learner", "Assignment", "Version", "Submitted", ""]}>
            {queue.map(({ s, a, l, u }) => (
              <tr key={s.id}>
                <td className="font-medium">{l.name}</td>
                <td>{a.title}<p className="text-xs text-muted">{u.code}</p></td>
                <td>v{s.version} {s.isLate && <Badge tone="red">Late</Badge>}</td>
                <td className="text-muted">{relTime(s.submittedAt)}</td>
                <td className="text-right"><LinkButton size="sm" href={`/grading/${s.id}`}>Open</LinkButton></td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <Card>
        <CardTitle>Recently graded</CardTitle>
        <Table head={["Learner", "Assignment", "Outcome", "Graded", "QA"]}>
          {recent.map(({ g, s, a, l }) => (
            <tr key={g.id}>
              <td><Link className="hover:underline" href={`/grading/${s.id}`}>{l.name}</Link></td>
              <td>{a.title} v{s.version}</td>
              <td><StatusBadge status={g.outcome} /></td>
              <td className="text-muted">{fmtDate(g.gradedAt)}</td>
              <td><StatusBadge status={g.qaStatus === "none" ? "pending" : g.qaStatus} /></td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
