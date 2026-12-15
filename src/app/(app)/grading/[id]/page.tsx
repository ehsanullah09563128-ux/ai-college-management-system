import { notFound } from "next/navigation";
import Link from "next/link";
import { readFile } from "fs/promises";
import path from "path";
import mammoth from "mammoth";
import { desc, eq, and, inArray } from "drizzle-orm";
import { gradeSubmission } from "@/actions/assessment";
import { Badge, Card, CardTitle, Field, Flash, Input, PageHeader, Select, StatusBadge, Textarea, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { assignments, documents, grades, qualifications, submissions, units, users } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { sanitizeHtml } from "@/lib/docx";
import { UPLOAD_DIR } from "@/lib/files";
import { escapeHtml, fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

async function preview(doc: typeof documents.$inferSelect) {
  const file = path.join(/*turbopackIgnore: true*/ UPLOAD_DIR, path.basename(doc.path));
  try {
    if (doc.mime === "application/pdf") return <iframe title="Submission preview" src={`/api/files/${doc.id}?inline=1`} className="h-[600px] w-full rounded-lg border border-line" />;
    if (doc.mime.startsWith("image/")) return <img alt="Submission preview" src={`/api/files/${doc.id}?inline=1`} className="max-w-full rounded-lg" />; // eslint-disable-line @next/next/no-img-element
    if (doc.filename.endsWith(".docx")) {
      const { value } = await mammoth.convertToHtml({ buffer: await readFile(file) });
      return <div className="prose-lesson max-h-[600px] overflow-auto rounded-lg border border-line p-4" dangerouslySetInnerHTML={{ __html: sanitizeHtml(value) }} />;
    }
    if (doc.mime.startsWith("text/")) return <div className="prose-lesson max-h-[600px] overflow-auto whitespace-pre-wrap rounded-lg border border-line p-4" dangerouslySetInnerHTML={{ __html: escapeHtml((await readFile(file, "utf8")).slice(0, 20000)) }} />;
  } catch {
    return <p className="text-sm text-red-600">The file could not be read from storage.</p>;
  }
  return <p className="text-sm text-muted">Preview is not available for this file type — please download it.</p>;
}

export default async function GradeSubmissionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const user = await requirePerm("grading.view");
  const { id } = await params;
  const sp = await searchParams;
  const [row] = await db
    .select({ s: submissions, a: assignments, u: units, q: qualifications, l: users })
    .from(submissions)
    .innerJoin(assignments, eq(assignments.id, submissions.assignmentId))
    .innerJoin(units, eq(units.id, assignments.unitId))
    .innerJoin(qualifications, eq(qualifications.id, units.qualificationId))
    .innerJoin(users, eq(users.id, submissions.learnerId))
    .where(eq(submissions.id, Number(id)));
  if (!row) notFound();
  const [doc] = row.s.documentId ? await db.select().from(documents).where(eq(documents.id, row.s.documentId)) : [];
  const history = await db.select().from(submissions).where(and(eq(submissions.learnerId, row.l.id), eq(submissions.assignmentId, row.a.id))).orderBy(desc(submissions.version));
  const gs = await db.select().from(grades).where(inArray(grades.submissionId, history.map((h) => h.id)));
  const current = gs.find((g) => g.submissionId === row.s.id);
  const canGrade = can(user.role, "grading.grade");

  return (
    <>
      <Link href="/grading" className="text-sm text-muted hover:text-brand">← Grading queue</Link>
      <PageHeader title={`${row.l.name} — ${row.a.title}`} description={`${row.q.title} · ${row.u.code} · Version ${row.s.version} · submitted ${fmtDate(row.s.submittedAt, true)}`} actions={row.s.isLate ? <Badge tone="red">Late submission</Badge> : undefined} />
      <Flash sp={sp} />
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <Card>
            <CardTitle action={doc && <a href={`/api/files/${doc.id}`} className="text-sm text-brand underline">⬇ Download {doc.filename}</a>}>Submission</CardTitle>
            {row.s.comment && <p className="mb-3 rounded-lg bg-soft p-3 text-sm">Learner comment: {row.s.comment}</p>}
            {doc ? await preview(doc) : <p className="text-sm text-muted">No file attached.</p>}
          </Card>
          <Card>
            <CardTitle>Attempt history</CardTitle>
            <ol className="space-y-2 text-sm">
              {history.map((h) => {
                const g = gs.find((x) => x.submissionId === h.id);
                return <li key={h.id} className="flex items-center justify-between rounded-lg border border-line p-2.5"><span>v{h.version} · {fmtDate(h.submittedAt)} {h.id === row.s.id && <Badge tone="blue">current</Badge>}</span>{g ? <span className="flex items-center gap-2"><StatusBadge status={g.outcome} /><Link className="text-brand underline" href={`/grading/${h.id}`}>view</Link></span> : <StatusBadge status="submitted" />}</li>;
              })}
            </ol>
          </Card>
        </div>
        <div className="lg:col-span-2">
          <Card>
            <CardTitle>{current ? "Grade (editable)" : "Grade submission"}</CardTitle>
            {canGrade ? (
              <form action={gradeSubmission} className="space-y-3">
                <input type="hidden" name="submissionId" value={row.s.id} />
                <Field label="Outcome"><Select name="outcome" required defaultValue={current?.outcome}>{row.q.gradingOutcomes.map((o) => <option key={o} value={o}>{o[0].toUpperCase() + o.slice(1)}</option>)}</Select></Field>
                <Field label={`Marks (max ${row.a.maxMarks})`}><Input name="marks" type="number" min={0} max={row.a.maxMarks} defaultValue={current?.marks ?? ""} /></Field>
                <Field label="Feedback to learner"><Textarea name="feedback" rows={7} required defaultValue={current?.feedback} /></Field>
                <Field label="Resubmission window if Refer (days)"><Input name="resubmitDays" type="number" min={1} max={60} defaultValue={14} /></Field>
                <Field label="Annotated document (optional)"><Input name="annotated" type="file" accept=".pdf,.doc,.docx,.odt,.png,.jpg,.jpeg" className="h-auto py-2" /></Field>
                <SubmitButton className="w-full">{current ? "Update grade" : "Submit grade & notify learner"}</SubmitButton>
              </form>
            ) : current ? (
              <div className="space-y-2 text-sm"><StatusBadge status={current.outcome} /><p className="whitespace-pre-wrap">{current.feedback}</p></div>
            ) : <p className="text-sm text-muted">Not graded yet.</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
