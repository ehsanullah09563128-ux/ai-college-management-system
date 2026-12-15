import Link from "next/link";
import { asc, count, eq } from "drizzle-orm";
import { createQualification } from "@/actions/academic";
import { Card, Details, Field, Flash, Input, PageHeader, StatusBadge, Textarea, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { awardingBodies, qualifications, units } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { money } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Qualification Builder" };

export default async function QualificationsPage({ searchParams }: { searchParams: SP }) {
  await requirePerm("qualifications.manage");
  const sp = await searchParams;
  const rows = await db
    .select({ q: qualifications, body: awardingBodies.name, units: count(units.id) })
    .from(qualifications)
    .leftJoin(awardingBodies, eq(awardingBodies.id, qualifications.awardingBodyId))
    .leftJoin(units, eq(units.qualificationId, qualifications.id))
    .groupBy(qualifications.id, awardingBodies.name)
    .orderBy(asc(qualifications.title));
  return (
    <>
      <PageHeader title="Qualification Builder" description="Qualification → Units → Learning Outcomes → Assessment Criteria → Lessons → Assignments. Nothing is hard-coded." />
      <Flash sp={sp} />
      <div className="mb-6">
        <Details summary="＋ Create qualification">
          <form action={createQualification} className="grid gap-3 sm:grid-cols-3">
            <Field label="Code"><Input name="code" required placeholder="LVL4-HSC" /></Field>
            <Field label="Title" className="sm:col-span-2"><Input name="title" required /></Field>
            <Field label="Level"><Input name="level" placeholder="Level 4" /></Field>
            <Field label="Awarding body"><Input name="awardingBody" placeholder="e.g. National Awarding Organisation" /></Field>
            <Field label="Fee (£)"><Input name="fee" type="number" min={0} defaultValue={0} /></Field>
            <Field label="Grading outcomes" hint="Comma separated, configurable per qualification"><Input name="gradingOutcomes" defaultValue="pass, merit, distinction, refer, fail" /></Field>
            <Field label="Outcomes that count as a pass"><Input name="passOutcomes" defaultValue="pass, merit, distinction" /></Field>
            <Field label="Description" className="sm:col-span-3"><Textarea name="description" rows={2} /></Field>
            <div><SubmitButton>Create</SubmitButton></div>
          </form>
        </Details>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {rows.map(({ q, body, units: n }) => (
          <Link key={q.id} href={`/qualifications/${q.id}`}>
            <Card className="h-full transition-colors hover:border-brand">
              <div className="flex items-start justify-between gap-2"><h2 className="font-semibold">{q.title}</h2><StatusBadge status={q.status} /></div>
              <p className="mt-1 text-sm text-muted">{q.code} · {q.level} · {body}</p>
              <p className="mt-3 text-sm">{n} units · {money(q.fee)}</p>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
