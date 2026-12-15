import { notFound } from "next/navigation";
import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { deleteLesson, runAiTool, setLessonStatus, updateLesson, uploadLesson } from "@/actions/academic";
import { Badge, Card, CardTitle, Field, Flash, Input, LinkButton, PageHeader, Select, StatusBadge, Textarea, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { lessons, qualifications, units } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { STEP_LABEL } from "@/lib/types";

export const dynamic = "force-dynamic";

const TOOLS: [string, string][] = [
  ["mcq", "Generate MCQs"], ["tf", "Generate True/False"], ["knowledge_check", "Regenerate knowledge check"], ["glossary", "Generate glossary"],
  ["summary", "Generate summary"], ["flashcards", "Generate flashcards"], ["objectives", "Generate learning objectives"], ["revision", "Generate revision notes"],
  ["tutor", "Generate tutor notes"], ["images", "Suggest images"], ["smartart", "Suggest SmartArt equivalents"], ["improve", "Suggest improvements"],
];

export default async function LessonEditor({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const user = await requirePerm("content.view");
  const { id } = await params;
  const sp = await searchParams;
  const [row] = await db.select({ l: lessons, u: units, q: qualifications }).from(lessons).innerJoin(units, eq(units.id, lessons.unitId)).innerJoin(qualifications, eq(qualifications.id, units.qualificationId)).where(eq(lessons.id, Number(id)));
  if (!row) notFound();
  const { l, u, q } = row;
  const allUnits = await db.select().from(units).orderBy(asc(units.qualificationId), asc(units.position));
  const manage = can(user.role, "content.manage");
  const review = can(user.role, "content.review");
  const ins = l.aiInsights;

  return (
    <>
      <Link href="/content" className="text-sm text-muted hover:text-brand">← Content Studio</Link>
      <PageHeader
        title={l.title}
        description={`${q.code} · ${u.code} ${u.title} · ${l.steps.length} steps · ~${l.estMinutes} min · source: ${l.sourceFile ?? "manual"}`}
        actions={<><StatusBadge status={l.status} /><LinkButton variant="secondary" href={`/learn/lesson/${l.id}?preview=1`}>▶ Preview as learner</LinkButton></>}
      />
      <Flash sp={sp} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardTitle>Learning flow</CardTitle>
            <ol className="space-y-3">
              {l.steps.map((s, i) => (
                <li key={s.id} className="rounded-lg border border-line p-3">
                  <div className="flex items-center justify-between"><p className="text-sm font-semibold">{i + 1}. {s.title}</p><Badge tone="violet">{STEP_LABEL[s.type]}</Badge></div>
                  {s.questions ? (
                    <ul className="mt-2 space-y-1.5 text-sm">{s.questions.map((qq) => <li key={qq.id}><span className="text-muted">[{qq.kind.toUpperCase()}]</span> {qq.prompt}<span className="ml-1 text-emerald-600">→ {qq.options[qq.answer]}</span></li>)}</ul>
                  ) : s.html ? <div className="prose-lesson mt-2 max-h-48 overflow-auto text-sm" dangerouslySetInnerHTML={{ __html: s.html }} /> : null}
                </li>
              ))}
            </ol>
          </Card>
          {(ins?.improvements || ins?.images || ins?.smartArt) && (
            <Card>
              <CardTitle>AI suggestions</CardTitle>
              {ins.improvements && <><h3 className="text-sm font-semibold">Content improvements</h3><ul className="mb-3 list-disc pl-5 text-sm">{ins.improvements.map((x) => <li key={x}>{x}</li>)}</ul></>}
              {ins.images && <><h3 className="text-sm font-semibold">Suggested images</h3><ul className="mb-3 list-disc pl-5 text-sm">{ins.images.map((x) => <li key={x}>{x}</li>)}</ul></>}
              {ins.smartArt && <><h3 className="text-sm font-semibold">SmartArt equivalents</h3><ul className="list-disc pl-5 text-sm">{ins.smartArt.map((x) => <li key={x}>{x}</li>)}</ul></>}
            </Card>
          )}
          <div className="grid gap-6 md:grid-cols-2">
            <Card><CardTitle>Objectives & criteria</CardTitle><ul className="list-disc pl-5 text-sm">{l.objectives.map((o) => <li key={o}>{o}</li>)}</ul>{l.criteria.length > 0 && <ul className="mt-3 list-disc pl-5 text-sm text-muted">{l.criteria.map((o) => <li key={o}>{o}</li>)}</ul>}</Card>
            <Card><CardTitle>Glossary ({l.glossary.length})</CardTitle><dl className="space-y-1 text-sm">{l.glossary.map((g) => <div key={g.term}><dt className="inline font-medium">{g.term}: </dt><dd className="inline text-muted">{g.definition}</dd></div>)}</dl></Card>
            <Card><CardTitle>Revision notes</CardTitle><pre className="whitespace-pre-wrap font-sans text-sm">{l.revisionNotes ?? "—"}</pre></Card>
            <Card><CardTitle>Tutor notes</CardTitle><pre className="whitespace-pre-wrap font-sans text-sm">{l.tutorNotes ?? "—"}</pre></Card>
          </div>
        </div>

        <div className="space-y-6">
          <Card>
            <CardTitle>Workflow</CardTitle>
            {l.reviewNotes && <p className="mb-3 rounded-lg bg-soft p-2 text-sm">Review notes: {l.reviewNotes}</p>}
            <form action={setLessonStatus} className="space-y-2">
              <input type="hidden" name="lessonId" value={l.id} />
              {review && <Textarea name="notes" rows={2} placeholder="Review notes (optional)" aria-label="Review notes" />}
              <div className="flex flex-wrap gap-2">
                {manage && l.status === "draft" && <button name="status" value="in_review" className="h-9 rounded-lg border border-line px-3 text-sm hover:bg-soft">Request review</button>}
                {review && l.status !== "published" && <button name="status" value="published" className="h-9 rounded-lg bg-brand px-3 text-sm font-medium text-brand-fg">Publish</button>}
                {review && l.status !== "draft" && <button name="status" value="draft" className="h-9 rounded-lg border border-line px-3 text-sm hover:bg-soft">{l.status === "published" ? "Unpublish" : "Return to draft"}</button>}
              </div>
            </form>
          </Card>
          {manage && (
            <>
              <Card>
                <CardTitle>AI tools</CardTitle>
                <div className="grid gap-2">
                  {TOOLS.map(([k, label]) => (
                    <form key={k} action={runAiTool}><input type="hidden" name="lessonId" value={l.id} /><input type="hidden" name="tool" value={k} /><SubmitButton variant="secondary" size="sm" className="w-full justify-start" pendingText="Generating…">✨ {label}</SubmitButton></form>
                  ))}
                </div>
              </Card>
              <Card>
                <CardTitle>Details</CardTitle>
                <form action={updateLesson} className="space-y-2">
                  <input type="hidden" name="lessonId" value={l.id} />
                  <Field label="Title"><Input name="title" defaultValue={l.title} /></Field>
                  <Field label="Unit"><Select name="unitId" defaultValue={l.unitId}>{allUnits.map((x) => <option key={x.id} value={x.id}>{x.code} {x.title}</option>)}</Select></Field>
                  <div className="grid grid-cols-2 gap-2"><Field label="Order"><Input name="position" type="number" defaultValue={l.position} /></Field><Field label="Quiz pass mark %"><Input name="passMark" type="number" defaultValue={l.passMark} /></Field></div>
                  <SubmitButton variant="secondary">Save</SubmitButton>
                </form>
              </Card>
              <Card>
                <CardTitle>Replace from document</CardTitle>
                <form action={uploadLesson} className="space-y-2"><input type="hidden" name="lessonId" value={l.id} /><input type="hidden" name="unitId" value={l.unitId} /><Input name="file" type="file" accept=".docx,.md,.txt" className="h-auto py-2" aria-label="Document" /><SubmitButton variant="secondary" pendingText="Parsing…">Re-parse & replace</SubmitButton></form>
                <form action={deleteLesson} className="mt-3"><input type="hidden" name="lessonId" value={l.id} /><SubmitButton variant="danger" size="sm" confirm="Delete this lesson permanently?">Delete lesson</SubmitButton></form>
              </Card>
            </>
          )}
        </div>
      </div>
    </>
  );
}
