import Link from "next/link";
import { asc, desc, eq } from "drizzle-orm";
import { decideExtension, uploadLesson } from "@/actions/academic";
import { Card, CardTitle, EmptyState, Field, Flash, Input, PageHeader, Select, Stat, StatusBadge, Table, Textarea, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { assignments, extensionRequests, lessons, qualifications, units, users } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Content Studio" };

export default async function ContentPage({ searchParams }: { searchParams: SP }) {
  const user = await requirePerm("content.view");
  const sp = await searchParams;
  const rows = await db
    .select({ l: lessons, u: units, q: qualifications })
    .from(lessons)
    .innerJoin(units, eq(units.id, lessons.unitId))
    .innerJoin(qualifications, eq(qualifications.id, units.qualificationId))
    .orderBy(desc(lessons.updatedAt));
  const allUnits = await db.select({ u: units, q: qualifications.code }).from(units).innerJoin(qualifications, eq(qualifications.id, units.qualificationId)).orderBy(asc(units.qualificationId), asc(units.position));
  const exts = can(user.role, "qualifications.manage")
    ? await db.select({ e: extensionRequests, l: users, a: assignments }).from(extensionRequests).innerJoin(users, eq(users.id, extensionRequests.learnerId)).innerJoin(assignments, eq(assignments.id, extensionRequests.assignmentId)).where(eq(extensionRequests.status, "pending"))
    : [];
  const manage = can(user.role, "content.manage");
  const count = (s: string) => rows.filter((r) => r.l.status === s).length;
  const questions = rows.reduce((a, r) => a + r.l.steps.reduce((x, s) => x + (s.questions?.length ?? 0), 0), 0);

  return (
    <>
      <PageHeader title="Content Studio" description="Upload a structured Word document or Markdown file — it is converted into an interactive lesson automatically. No PowerPoint required." />
      <Flash sp={sp} />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Draft lessons" value={count("draft")} />
        <Stat label="Review requests" value={count("in_review")} />
        <Stat label="Published lessons" value={count("published")} tone="green" />
        <Stat label="Assessed questions" value={questions} />
        <Stat label="Glossary terms" value={rows.reduce((a, r) => a + r.l.glossary.length, 0)} />
      </div>

      {manage && (
        <Card className="mb-6">
          <CardTitle>Convert a document into a lesson</CardTitle>
          <form action={uploadLesson} className="grid gap-3 md:grid-cols-2">
            <Field label="Unit"><Select name="unitId" required>{allUnits.map(({ u, q }) => <option key={u.id} value={u.id}>{q} · {u.code} {u.title}</option>)}</Select></Field>
            <Field label="Word (.docx) or Markdown file" hint="Sections: Title, Learning Outcome, Assessment Criteria, Introduction, Content, Example, Activity, Knowledge Check, Case Study, Reflection, Quiz, Summary, Additional Reading, Glossary"><Input name="file" type="file" accept=".docx,.md,.txt" className="h-auto py-2" /></Field>
            <Field label="…or paste Markdown" className="md:col-span-2"><Textarea name="markdown" rows={4} placeholder={"# Title: My lesson\n\n## Introduction\n…"} /></Field>
            <div><SubmitButton pendingText="Parsing document…">Convert to interactive lesson</SubmitButton></div>
          </form>
        </Card>
      )}

      {exts.length > 0 && (
        <Card className="mb-6">
          <CardTitle>Extension requests</CardTitle>
          <ul className="divide-y divide-line text-sm">
            {exts.map(({ e, l, a }) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div><p className="font-medium">{l.name} · {a.title}</p><p className="text-muted">+{e.requestedDays} days — {e.reason}</p></div>
                <form action={decideExtension} className="flex gap-2"><input type="hidden" name="id" value={e.id} /><button name="decision" value="approve" className="h-8 rounded-lg bg-brand px-3 text-xs font-medium text-brand-fg">Approve</button><button name="decision" value="reject" className="h-8 rounded-lg border border-line px-3 text-xs">Decline</button></form>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <CardTitle>All lessons</CardTitle>
        {!rows.length ? <EmptyState>No lessons yet — upload your first document above.</EmptyState> : (
          <Table head={["Lesson", "Unit", "Steps", "Questions", "Status", "Updated"]}>
            {rows.map(({ l, u, q }) => (
              <tr key={l.id}>
                <td><Link className="font-medium hover:underline" href={`/content/lessons/${l.id}`}>{l.title}</Link><p className="text-xs text-muted">{l.sourceFile}</p></td>
                <td>{q.code} · {u.code}</td>
                <td>{l.steps.length}</td>
                <td>{l.steps.reduce((a, s) => a + (s.questions?.length ?? 0), 0)}</td>
                <td><StatusBadge status={l.status} /></td>
                <td className="text-muted">{fmtDate(l.updatedAt)}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
