import { notFound } from "next/navigation";
import Link from "next/link";
import { asc, eq, inArray } from "drizzle-orm";
import { addBatch, addCriterion, addIntake, addOutcome, addUnit, deleteItem, saveAssignment, updateQualification, updateUnit } from "@/actions/academic";
import { Badge, Card, CardTitle, Details, Field, Flash, Input, LinkButton, PageHeader, Textarea, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { assessmentCriteria, assignments, batches, intakes, learningOutcomes, lessons, qualifications, units } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { UNLOCK_LABELS, type UnlockRule } from "@/lib/types";
import { fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

function Del({ kind, id, qid }: { kind: string; id: number; qid: number }) {
  return (
    <form action={deleteItem} className="inline">
      <input type="hidden" name="kind" value={kind} /><input type="hidden" name="id" value={id} /><input type="hidden" name="qualificationId" value={qid} />
      <SubmitButton size="sm" variant="ghost" confirm={`Delete this ${kind}?`} pendingText="…">✕</SubmitButton>
    </form>
  );
}

export default async function QualificationBuilder({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  await requirePerm("qualifications.manage");
  const { id } = await params;
  const sp = await searchParams;
  const [q] = await db.select().from(qualifications).where(eq(qualifications.id, Number(id)));
  if (!q) notFound();
  const us = await db.select().from(units).where(eq(units.qualificationId, q.id)).orderBy(asc(units.position));
  const ids = us.map((u) => u.id);
  const los = ids.length ? await db.select().from(learningOutcomes).where(inArray(learningOutcomes.unitId, ids)).orderBy(asc(learningOutcomes.position)) : [];
  const acs = los.length ? await db.select().from(assessmentCriteria).where(inArray(assessmentCriteria.learningOutcomeId, los.map((l) => l.id))) : [];
  const ls = ids.length ? await db.select().from(lessons).where(inArray(lessons.unitId, ids)).orderBy(asc(lessons.position)) : [];
  const asg = ids.length ? await db.select().from(assignments).where(inArray(assignments.unitId, ids)) : [];
  const ints = await db.select().from(intakes).where(eq(intakes.qualificationId, q.id)).orderBy(asc(intakes.startDate));
  const bs = ints.length ? await db.select().from(batches).where(inArray(batches.intakeId, ints.map((i) => i.id))) : [];

  return (
    <>
      <Link href="/qualifications" className="text-sm text-muted hover:text-brand">← Qualifications</Link>
      <PageHeader title={q.title} description={`${q.code} · ${q.level ?? ""}`} />
      <Flash sp={sp} />
      <Card className="mb-6">
        <CardTitle>Qualification settings</CardTitle>
        <form action={updateQualification} className="grid gap-3 sm:grid-cols-3">
          <input type="hidden" name="id" value={q.id} />
          <Field label="Code"><Input name="code" defaultValue={q.code} required /></Field>
          <Field label="Title" className="sm:col-span-2"><Input name="title" defaultValue={q.title} required /></Field>
          <Field label="Level"><Input name="level" defaultValue={q.level ?? ""} /></Field>
          <Field label="Fee (£)"><Input name="fee" type="number" defaultValue={q.fee} /></Field>
          <Field label="Grading outcomes"><Input name="gradingOutcomes" defaultValue={q.gradingOutcomes.join(", ")} /></Field>
          <Field label="Pass outcomes"><Input name="passOutcomes" defaultValue={q.passOutcomes.join(", ")} /></Field>
          <Field label="Description" className="sm:col-span-2"><Input name="description" defaultValue={q.description ?? ""} /></Field>
          <div className="flex items-end"><SubmitButton>Save</SubmitButton></div>
        </form>
      </Card>

      <h2 className="mb-3 text-lg font-semibold">Units</h2>
      <div className="mb-4 space-y-3">
        {us.map((u) => {
          const uLos = los.filter((l) => l.unitId === u.id);
          const uLessons = ls.filter((l) => l.unitId === u.id);
          const a = asg.find((x) => x.unitId === u.id);
          return (
            <Details key={u.id} summary={<span>{u.position}. {u.code} — {u.title} <Badge className="ml-2">{uLessons.length} lessons</Badge></span>}>
              <div className="grid gap-6 xl:grid-cols-2">
                <form action={updateUnit} className="space-y-3">
                  <input type="hidden" name="unitId" value={u.id} /><input type="hidden" name="qualificationId" value={q.id} />
                  <div className="grid gap-3 sm:grid-cols-4">
                    <Field label="Title" className="sm:col-span-2"><Input name="title" defaultValue={u.title} /></Field>
                    <Field label="Order"><Input name="position" type="number" defaultValue={u.position} /></Field>
                    <Field label="Credits"><Input name="credits" type="number" defaultValue={u.credits} /></Field>
                  </div>
                  <Field label="Description"><Input name="description" defaultValue={u.description ?? ""} /></Field>
                  <input type="hidden" name="hours" value={u.estimatedHours} />
                  <fieldset className="rounded-lg bg-soft p-3">
                    <legend className="px-1 text-sm font-semibold">Unlock rule — required before the NEXT unit opens</legend>
                    <div className="mt-1 grid gap-1.5 text-sm">
                      {(Object.keys(UNLOCK_LABELS) as (keyof UnlockRule)[]).map((k) => (
                        <label key={k} className="flex items-center gap-2"><input type="checkbox" name={k} defaultChecked={u.unlockRule[k]} />{UNLOCK_LABELS[k]}</label>
                      ))}
                    </div>
                    <p className="mt-2 text-xs text-muted">Admin override is available per learner from the Learners page. A “Refer” always locks the next unit.</p>
                  </fieldset>
                  <div className="flex gap-2"><SubmitButton>Save unit</SubmitButton></div>
                </form>

                <div className="space-y-4">
                  <div>
                    <h3 className="mb-2 text-sm font-semibold">Learning outcomes & assessment criteria</h3>
                    <ul className="space-y-2 text-sm">
                      {uLos.map((lo) => (
                        <li key={lo.id} className="rounded-lg border border-line p-2.5">
                          <p className="flex justify-between gap-2"><span><b>LO{lo.position}</b> {lo.text}</span><Del kind="outcome" id={lo.id} qid={q.id} /></p>
                          <ul className="mt-1 space-y-0.5 pl-3 text-muted">{acs.filter((c) => c.learningOutcomeId === lo.id).map((c) => <li key={c.id} className="flex justify-between gap-2"><span>{c.ref} {c.text}</span><Del kind="criterion" id={c.id} qid={q.id} /></li>)}</ul>
                          <form action={addCriterion} className="mt-2 flex gap-1.5"><input type="hidden" name="outcomeId" value={lo.id} /><input type="hidden" name="qualificationId" value={q.id} /><Input name="ref" placeholder="Ref" className="h-8 w-16" aria-label="Criterion reference" /><Input name="text" placeholder="Assessment criterion" className="h-8" aria-label="Criterion text" /><SubmitButton size="sm" variant="secondary" pendingText="…">Add</SubmitButton></form>
                        </li>
                      ))}
                    </ul>
                    <form action={addOutcome} className="mt-2 flex gap-1.5"><input type="hidden" name="unitId" value={u.id} /><input type="hidden" name="qualificationId" value={q.id} /><Input name="text" placeholder="New learning outcome" aria-label="Learning outcome" /><SubmitButton variant="secondary" pendingText="…">Add LO</SubmitButton></form>
                  </div>
                  <div>
                    <h3 className="mb-2 text-sm font-semibold">Lessons</h3>
                    <ul className="space-y-1 text-sm">{uLessons.map((l) => <li key={l.id} className="flex justify-between"><Link className="hover:underline" href={`/content/lessons/${l.id}`}>{l.title}</Link><Badge tone={l.status === "published" ? "green" : "amber"}>{l.status.replace("_", " ")}</Badge></li>)}</ul>
                    <LinkButton className="mt-2" size="sm" variant="secondary" href="/content">Upload a lesson in Content Studio</LinkButton>
                  </div>
                  <form action={saveAssignment} className="space-y-2 rounded-lg border border-line p-3">
                    <h3 className="text-sm font-semibold">Assignment {a && <Badge tone="green">configured</Badge>}</h3>
                    <input type="hidden" name="unitId" value={u.id} /><input type="hidden" name="qualificationId" value={q.id} />
                    <Input name="title" defaultValue={a?.title ?? `${u.title} – Assignment`} aria-label="Assignment title" />
                    <Textarea name="brief" rows={3} defaultValue={a?.brief} placeholder="Assignment brief" aria-label="Brief" />
                    <div className="grid grid-cols-3 gap-2">
                      <Field label="Due (days after start)"><Input name="deadlineDays" type="number" defaultValue={a?.deadlineDays ?? 30} /></Field>
                      <Field label="Late window (days)"><Input name="lateDays" type="number" defaultValue={a?.lateDays ?? 7} /></Field>
                      <Field label="Max marks"><Input name="maxMarks" type="number" defaultValue={a?.maxMarks ?? 100} /></Field>
                    </div>
                    <Field label="Worksheet (optional)"><Input name="worksheet" type="file" className="h-auto py-2" /></Field>
                    <div className="flex items-center justify-between"><SubmitButton variant="secondary">Save assignment</SubmitButton>{a && <Del kind="assignment" id={a.id} qid={q.id} />}</div>
                  </form>
                  <Del kind="unit" id={u.id} qid={q.id} />
                </div>
              </div>
            </Details>
          );
        })}
      </div>
      <Card className="mb-8">
        <CardTitle>Add unit</CardTitle>
        <form action={addUnit} className="grid gap-3 sm:grid-cols-5">
          <input type="hidden" name="qualificationId" value={q.id} />
          <Field label="Title" className="sm:col-span-2"><Input name="title" required /></Field>
          <Field label="Code"><Input name="code" placeholder="U4" /></Field>
          <Field label="Credits"><Input name="credits" type="number" defaultValue={10} /></Field>
          <div className="flex items-end"><SubmitButton>Add unit</SubmitButton></div>
        </form>
      </Card>

      <Card>
        <CardTitle>Intakes & batches</CardTitle>
        <ul className="mb-4 space-y-2 text-sm">
          {ints.map((i) => (
            <li key={i.id} className="rounded-lg border border-line p-3">
              <p className="font-medium">{i.name} <span className="text-muted">· starts {fmtDate(i.startDate)}</span></p>
              <p className="text-muted">{bs.filter((b) => b.intakeId === i.id).map((b) => `${b.name} (cap ${b.capacity})`).join(" · ")}</p>
              <form action={addBatch} className="mt-2 flex gap-1.5"><input type="hidden" name="intakeId" value={i.id} /><input type="hidden" name="qualificationId" value={q.id} /><Input name="name" placeholder="New batch name" className="h-8" aria-label="Batch name" /><Input name="capacity" type="number" defaultValue={30} className="h-8 w-20" aria-label="Capacity" /><SubmitButton size="sm" variant="secondary" pendingText="…">Add batch</SubmitButton></form>
            </li>
          ))}
        </ul>
        <form action={addIntake} className="grid gap-3 sm:grid-cols-4">
          <input type="hidden" name="qualificationId" value={q.id} />
          <Field label="Intake name" className="sm:col-span-2"><Input name="name" placeholder="January 2027 Intake" required /></Field>
          <Field label="Start date"><Input name="startDate" type="date" required /></Field>
          <div className="flex items-end"><SubmitButton>Add intake</SubmitButton></div>
        </form>
      </Card>
    </>
  );
}
