import Link from "next/link";
import { inArray } from "drizzle-orm";
import { Card, EmptyState, PageHeader, StatusBadge, Table } from "@/components/ui";
import { db } from "@/db";
import { grades } from "@/db/schema";
import { requireLearner } from "@/lib/auth";
import { getLearnerOverview } from "@/lib/progress";
import { fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Transcript" };

export default async function TranscriptPage() {
  const user = await requireLearner();
  const ov = await getLearnerOverview(user.id);
  if (!ov) return <EmptyState>No enrolment found.</EmptyState>;
  const ids = ov.units.map((u) => u.latest?.submission.id).filter((x): x is number => !!x);
  const gs = ids.length ? await db.select().from(grades).where(inArray(grades.submissionId, ids)) : [];
  return (
    <>
      <Link href="/certificates" className="text-sm text-muted hover:text-brand">← Certificate Vault</Link>
      <PageHeader title="Academic transcript" description={`${user.name} · ${ov.qualification.title} (${ov.qualification.code})`} />
      <Card>
        <Table head={["Unit", "Credits", "Lectures", "Assignment outcome", "Marks", "Completed"]}>
          {ov.units.map((u) => {
            const g = gs.find((x) => x.submissionId === u.latest?.submission.id);
            const finished = u.lessons.map((l) => l.progress?.completedAt).filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime())[0];
            return (
              <tr key={u.unit.id}>
                <td className="font-medium">{u.unit.code} {u.unit.title}</td><td>{u.unit.credits}</td><td>{u.lessonsDone}/{u.lessonsTotal}</td>
                <td>{g ? <StatusBadge status={g.outcome} /> : "—"}</td><td>{g?.marks ?? "—"}</td><td>{u.complete ? fmtDate(g?.gradedAt ?? finished) : "In progress"}</td>
              </tr>
            );
          })}
        </Table>
        <p className="mt-4 text-sm text-muted">Overall progress {ov.percent}% · Enrolled {fmtDate(ov.enrolment.startedAt)}{ov.enrolment.completedAt && ` · Completed ${fmtDate(ov.enrolment.completedAt)}`}</p>
      </Card>
    </>
  );
}
