import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { asc, eq, inArray } from "drizzle-orm";
import { Badge, Card, CardTitle, LinkButton, PageHeader, ProgressBar, StatusBadge } from "@/components/ui";
import { db } from "@/db";
import { assessmentCriteria, learningOutcomes } from "@/db/schema";
import { requireLearner } from "@/lib/auth";
import { getLearnerOverview } from "@/lib/progress";
import { fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function UnitPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireLearner();
  const { id } = await params;
  const ov = await getLearnerOverview(user.id);
  const us = ov?.units.find((u) => u.unit.id === Number(id));
  if (!us) notFound();
  if (us.locked) redirect("/learn?error=That+unit+is+locked");
  const los = await db.select().from(learningOutcomes).where(eq(learningOutcomes.unitId, us.unit.id)).orderBy(asc(learningOutcomes.position));
  const acs = los.length ? await db.select().from(assessmentCriteria).where(inArray(assessmentCriteria.learningOutcomeId, los.map((l) => l.id))) : [];
  return (
    <>
      <Link href="/learn" className="text-sm text-muted hover:text-brand">← My Learning</Link>
      <PageHeader title={`${us.unit.code}: ${us.unit.title}`} description={us.unit.description ?? undefined} />
      <ProgressBar value={us.percent} className="mb-6" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardTitle>Lectures</CardTitle>
            <ol className="divide-y divide-line">
              {us.lessons.map(({ lesson, progress }, i) => (
                <li key={lesson.id} className="flex items-center justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium">{i + 1}. {lesson.title}</p>
                    <p className="text-xs text-muted">{lesson.estMinutes} min · {lesson.steps.length} steps{progress?.quizScore != null && ` · quiz ${progress.quizScore}%`}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {progress?.completed ? <Badge tone="green">Completed</Badge> : progress ? <Badge tone="amber">In progress</Badge> : null}
                    <LinkButton size="sm" variant={progress?.completed ? "secondary" : "primary"} href={`/learn/lesson/${lesson.id}`}>{progress?.completed ? "Review" : progress ? "Resume" : "Start"}</LinkButton>
                  </div>
                </li>
              ))}
              {!us.lessons.length && <li className="py-3 text-sm text-muted">Lessons are being prepared.</li>}
            </ol>
          </Card>
          {us.assignment && (
            <Card>
              <CardTitle action={<StatusBadge status={us.assignmentStatus} />}>Assignment: {us.assignment.title}</CardTitle>
              <p className="text-sm text-muted">Due {fmtDate(us.dueAt)} · late window until {fmtDate(us.lateUntil)}</p>
              <LinkButton className="mt-3" href={`/assignments/${us.assignment.id}`}>Open assignment</LinkButton>
            </Card>
          )}
        </div>
        <Card>
          <CardTitle>Learning outcomes & criteria</CardTitle>
          <ul className="space-y-3 text-sm">
            {los.map((lo) => (
              <li key={lo.id}>
                <p className="font-medium">LO{lo.position}. {lo.text}</p>
                <ul className="mt-1 space-y-1 text-muted">{acs.filter((a) => a.learningOutcomeId === lo.id).map((a) => <li key={a.id}>{a.ref} {a.text}</li>)}</ul>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
