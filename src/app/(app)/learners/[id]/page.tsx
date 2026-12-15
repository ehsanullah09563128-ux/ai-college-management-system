import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import { overrideUnit } from "@/actions/admissions";
import { Badge, Card, CardTitle, Flash, Input, PageHeader, ProgressBar, StatusBadge, Table, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { certificateApplications, enrolments, qualifications, users } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { getOverview } from "@/lib/progress";
import { fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function LearnerDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const staff = await requirePerm("learners.view");
  const { id } = await params;
  const sp = await searchParams;
  const [learner] = await db.select().from(users).where(eq(users.id, Number(id)));
  if (!learner || learner.role !== "learner") notFound();
  const [row] = await db.select({ e: enrolments, q: qualifications }).from(enrolments).innerJoin(qualifications, eq(qualifications.id, enrolments.qualificationId)).where(eq(enrolments.learnerId, learner.id)).orderBy(desc(enrolments.createdAt)).limit(1);
  const ov = row && row.e.status !== "pending" && row.e.status !== "rejected" ? await getOverview(row.e, row.q) : null;
  const [app] = row ? await db.select().from(certificateApplications).where(eq(certificateApplications.enrolmentId, row.e.id)) : [];
  const canOverride = can(staff.role, "learners.override");
  return (
    <>
      <PageHeader title={learner.name} description={`${learner.email}${learner.phone ? " · " + learner.phone : ""}`} actions={<StatusBadge status={learner.status} />} />
      <Flash sp={sp} />
      {!row || !ov ? <Card>No active enrolment yet.</Card> : (
        <>
          <div className="mb-6 grid gap-4 md:grid-cols-3">
            <Card><p className="text-xs uppercase text-muted">Qualification</p><p className="mt-1 font-semibold">{row.q.title}</p><p className="text-xs text-muted">Started {fmtDate(row.e.startedAt)}</p></Card>
            <Card><p className="text-xs uppercase text-muted">Overall progress</p><p className="mt-1 text-2xl font-semibold">{ov.percent}%</p><ProgressBar value={ov.percent} className="mt-2" /></Card>
            <Card><p className="text-xs uppercase text-muted">Estimated completion</p><p className="mt-1 font-semibold">{ov.completed ? "Completed" : fmtDate(ov.etaDate)}</p><p className="text-xs text-muted">Certificate: {app ? app.status.replace("_", " ") : "not applied"}</p></Card>
          </div>
          <Card>
            <CardTitle>Unit progress</CardTitle>
            <Table head={["Unit", "Lectures", "Assignment", "Progress", "Access"]}>
              {ov.units.map((u) => (
                <tr key={u.unit.id}>
                  <td className="font-medium">{u.unit.code} · {u.unit.title}</td>
                  <td>{u.lessonsDone}/{u.lessonsTotal}</td>
                  <td><StatusBadge status={u.assignmentStatus} />{u.dueAt && <p className="text-xs text-muted">Due {fmtDate(u.dueAt)}</p>}</td>
                  <td className="w-40"><ProgressBar value={u.percent} /></td>
                  <td>
                    {u.locked ? <Badge tone="red">Locked</Badge> : <Badge tone="green">{u.overridden ? "Override" : "Unlocked"}</Badge>}
                    {canOverride && (u.locked || u.overridden) && (
                      <form action={overrideUnit} className="mt-1.5 flex gap-1">
                        <input type="hidden" name="enrolmentId" value={row.e.id} />
                        <input type="hidden" name="unitId" value={u.unit.id} />
                        <input type="hidden" name="learnerId" value={learner.id} />
                        {u.overridden ? <><input type="hidden" name="remove" value="1" /><SubmitButton size="sm" variant="ghost" pendingText="…">Remove override</SubmitButton></> : <><Input name="reason" placeholder="Reason" className="h-8 w-32" aria-label="Override reason" /><SubmitButton size="sm" variant="secondary" pendingText="…">Unlock</SubmitButton></>}
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          </Card>
        </>
      )}
    </>
  );
}
