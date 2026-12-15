import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { desc, eq, inArray } from "drizzle-orm";
import { requestExtension, submitAssignment } from "@/actions/learning";
import { Badge, Card, CardTitle, EmptyState, Field, Flash, Input, PageHeader, Select, StatusBadge, Textarea, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { assignments, documents, extensionRequests, grades, submissions } from "@/db/schema";
import { requireLearner } from "@/lib/auth";
import { getLearnerOverview } from "@/lib/progress";
import { fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function AssignmentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const user = await requireLearner();
  const { id } = await params;
  const sp = await searchParams;
  const [asg] = await db.select().from(assignments).where(eq(assignments.id, Number(id)));
  if (!asg) notFound();
  const ov = await getLearnerOverview(user.id);
  const st = ov?.units.find((u) => u.unit.id === asg.unitId);
  if (!st) notFound();
  if (st.locked) redirect("/assignments?error=That+unit+is+locked");

  const subs = await db.select().from(submissions).where(eq(submissions.learnerId, user.id)).orderBy(desc(submissions.version));
  const mine = subs.filter((s) => s.assignmentId === asg.id);
  const gs = mine.length ? await db.select().from(grades).where(inArray(grades.submissionId, mine.map((s) => s.id))) : [];
  const docIds = [...mine.map((s) => s.documentId), ...gs.map((g) => g.annotatedDocumentId), asg.worksheetDocId].filter((x): x is number => !!x);
  const docs = docIds.length ? await db.select().from(documents).where(inArray(documents.id, docIds)) : [];
  const exts = await db.select().from(extensionRequests).where(eq(extensionRequests.assignmentId, asg.id)).orderBy(desc(extensionRequests.createdAt));
  const worksheet = docs.find((d) => d.id === asg.worksheetDocId);
  const canSubmit = st.assignmentStatus === "not_submitted" || st.assignmentStatus === "refer";
  const due = st.assignmentStatus === "refer" ? st.latest?.grade?.resubmitDueAt ?? st.dueAt : st.dueAt;
  const overdue = !!due && due < new Date();

  return (
    <>
      <Link href="/assignments" className="text-sm text-muted hover:text-brand">← Assignments</Link>
      <PageHeader title={asg.title} description={`${st.unit.code}: ${st.unit.title}`} actions={<StatusBadge status={st.assignmentStatus} />} />
      <Flash sp={sp} />
      {st.assignmentStatus === "refer" && (
        <div className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">⚠ This work was <b>referred</b>. The next unit is locked until you resubmit and pass. Resubmission deadline: <b>{fmtDate(st.latest?.grade?.resubmitDueAt, true)}</b>.</div>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardTitle>Assignment brief</CardTitle>
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{asg.brief}</p>
            {worksheet && <a className="mt-3 inline-block text-sm text-brand underline" href={`/api/files/${worksheet.id}`}>⬇ Download worksheet ({worksheet.filename})</a>}
          </Card>

          {canSubmit && (
            <Card>
              <CardTitle>{mine.length ? "Resubmit your work" : "Submit your work"}</CardTitle>
              <form action={submitAssignment} className="space-y-3">
                <input type="hidden" name="assignmentId" value={asg.id} />
                <Field label="File" hint="PDF, Word, ODT, PowerPoint, Excel, image or text · max 15MB · virus scanned"><Input type="file" name="file" required accept=".pdf,.doc,.docx,.odt,.txt,.pptx,.xlsx,.png,.jpg,.jpeg" className="h-auto py-2" /></Field>
                <Field label="Comment for your grader (optional)"><Textarea name="comment" rows={2} /></Field>
                <SubmitButton pendingText="Uploading…">Submit assignment</SubmitButton>
                {overdue && <p className="text-sm text-amber-700 dark:text-amber-300">The deadline has passed — submissions are accepted until {fmtDate(st.lateUntil)} and marked late.</p>}
              </form>
            </Card>
          )}

          <Card>
            <CardTitle>Submission & grading history</CardTitle>
            {!mine.length ? <EmptyState>No submissions yet.</EmptyState> : (
              <ol className="space-y-4">
                {mine.map((s) => {
                  const g = gs.find((x) => x.submissionId === s.id);
                  const d = docs.find((x) => x.id === s.documentId);
                  const ann = docs.find((x) => x.id === g?.annotatedDocumentId);
                  return (
                    <li key={s.id} className="rounded-lg border border-line p-4 text-sm">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-medium">Version {s.version} · {fmtDate(s.submittedAt, true)} {s.isLate && <Badge tone="red">Late</Badge>}</p>
                        {g ? <StatusBadge status={g.outcome} /> : <StatusBadge status="submitted" />}
                      </div>
                      {d && <a className="mt-1 inline-block text-brand underline" href={`/api/files/${d.id}`}>⬇ {d.filename}</a>}
                      {g && (
                        <div className="mt-3 rounded-lg bg-soft p-3">
                          <p className="text-xs font-semibold uppercase text-muted">Feedback · {fmtDate(g.gradedAt)}{g.marks != null && ` · ${g.marks}/${asg.maxMarks} marks`}</p>
                          <p className="mt-1 whitespace-pre-wrap">{g.feedback}</p>
                          {ann && <a className="mt-2 inline-block text-brand underline" href={`/api/files/${ann.id}`}>⬇ Annotated document</a>}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardTitle>Deadlines</CardTitle>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Assigned</dt><dd>{fmtDate(ov!.enrolment.startedAt)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Due</dt><dd className="font-medium">{fmtDate(st.dueAt, true)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Late until</dt><dd>{fmtDate(st.lateUntil)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Reminders</dt><dd>7d · 3d · 1d · overdue</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Max marks</dt><dd>{asg.maxMarks}</dd></div>
            </dl>
          </Card>
          {canSubmit && (
            <Card>
              <CardTitle>Request an extension</CardTitle>
              <form action={requestExtension} className="space-y-3">
                <input type="hidden" name="assignmentId" value={asg.id} />
                <Field label="Extra days"><Select name="days" defaultValue="7"><option>3</option><option>7</option><option>14</option><option>21</option></Select></Field>
                <Field label="Reason"><Textarea name="reason" rows={3} required minLength={10} /></Field>
                <SubmitButton variant="secondary">Send request</SubmitButton>
              </form>
              {exts.length > 0 && <ul className="mt-3 space-y-1 text-xs text-muted">{exts.map((e) => <li key={e.id}>{fmtDate(e.createdAt)} · +{e.requestedDays}d · <StatusBadge status={e.status} /></li>)}</ul>}
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
