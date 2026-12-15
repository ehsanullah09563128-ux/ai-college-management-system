import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { qaReview } from "@/actions/assessment";
import { Card, CardTitle, Flash, Input, PageHeader, Stat, StatusBadge, Table, type SP } from "@/components/ui";
import { db } from "@/db";
import { assignments, grades, lessons, submissions, users } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { fmtDate, pct } from "@/lib/utils";
import { alias } from "drizzle-orm/pg-core";

export const dynamic = "force-dynamic";
export const metadata = { title: "Quality Assurance" };

export default async function QualityPage({ searchParams }: { searchParams: SP }) {
  await requirePerm("qa.review");
  const sp = await searchParams;
  const grader = alias(users, "grader");
  const rows = await db
    .select({ g: grades, s: submissions, a: assignments, l: users, gr: grader.name })
    .from(grades)
    .innerJoin(submissions, eq(submissions.id, grades.submissionId))
    .innerJoin(assignments, eq(assignments.id, submissions.assignmentId))
    .innerJoin(users, eq(users.id, submissions.learnerId))
    .leftJoin(grader, eq(grader.id, grades.graderId))
    .orderBy(desc(grades.gradedAt));
  const reviews = await db.select().from(lessons).where(eq(lessons.status, "in_review"));
  const done = rows.filter((r) => r.g.qaStatus !== "none").length;
  return (
    <>
      <PageHeader title="Quality Assurance" description="Sample graded work and review lessons submitted for publication." />
      <Flash sp={sp} />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <Stat label="Graded submissions" value={rows.length} />
        <Stat label="QA sampled" value={`${pct(done, rows.length)}%`} />
        <Stat label="Flagged" value={rows.filter((r) => r.g.qaStatus === "flagged").length} tone="red" />
        <Stat label="Lessons awaiting review" value={reviews.length} />
      </div>
      {reviews.length > 0 && (
        <Card className="mb-6">
          <CardTitle>Lesson review requests</CardTitle>
          <ul className="divide-y divide-line text-sm">{reviews.map((l) => <li key={l.id} className="flex justify-between py-2"><span>{l.title}</span><Link className="text-brand underline" href={`/content/lessons/${l.id}`}>Review</Link></li>)}</ul>
        </Card>
      )}
      <Card>
        <CardTitle>Graded work</CardTitle>
        <Table head={["Learner / assignment", "Grader", "Outcome", "Graded", "QA status", "Review"]}>
          {rows.map(({ g, s, a, l, gr }) => (
            <tr key={g.id}>
              <td><Link href={`/grading/${s.id}`} className="font-medium hover:underline">{l.name}</Link><p className="text-xs text-muted">{a.title} v{s.version}</p></td>
              <td>{gr}</td>
              <td><StatusBadge status={g.outcome} /></td>
              <td className="text-muted">{fmtDate(g.gradedAt)}</td>
              <td><StatusBadge status={g.qaStatus === "none" ? "pending" : g.qaStatus} />{g.qaNote && <p className="text-xs text-muted">{g.qaNote}</p>}</td>
              <td>
                <form action={qaReview} className="flex items-center gap-1">
                  <input type="hidden" name="gradeId" value={g.id} />
                  <Input name="note" placeholder="Note" className="h-8 w-28" aria-label="QA note" />
                  <button name="status" value="verified" className="h-8 rounded-lg border border-line px-2 text-xs hover:bg-soft" aria-label="Verify">✓</button>
                  <button name="status" value="flagged" className="h-8 rounded-lg border border-line px-2 text-xs hover:bg-soft" aria-label="Flag">⚑</button>
                </form>
              </td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
