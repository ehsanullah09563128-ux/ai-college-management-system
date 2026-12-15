import { asc, eq } from "drizzle-orm";
import { createLearner } from "@/actions/admissions";
import { Card, Field, Flash, Input, PageHeader, Select, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { batches, intakes, leads, qualifications } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Register learner" };

export default async function NewLearnerPage({ searchParams }: { searchParams: SP }) {
  await requirePerm("admissions.manage");
  const sp = await searchParams;
  const leadId = Number(sp.leadId) || null;
  const [lead] = leadId ? await db.select().from(leads).where(eq(leads.id, leadId)) : [];
  const quals = await db.select().from(qualifications).orderBy(asc(qualifications.title));
  const ints = await db.select().from(intakes).orderBy(asc(intakes.startDate));
  const bs = await db.select().from(batches);
  return (
    <>
      <PageHeader title="Register learner" description="Creates the learner account, assigns the qualification, batch and intake, and emails a secure registration link." />
      <Flash sp={sp} />
      <Card className="max-w-3xl">
        <form action={createLearner} className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="leadId" value={leadId ?? ""} />
          <Field label="Full name"><Input name="name" required defaultValue={lead?.name} /></Field>
          <Field label="Email"><Input name="email" type="email" required defaultValue={lead?.email ?? ""} /></Field>
          <Field label="Phone"><Input name="phone" type="tel" defaultValue={lead?.phone ?? ""} /></Field>
          <Field label="Qualification">
            <Select name="qualificationId" required defaultValue={lead?.qualificationId ?? undefined}>{quals.map((q) => <option key={q.id} value={q.id}>{q.code} — {q.title}</option>)}</Select>
          </Field>
          <Field label="Intake">
            <Select name="intakeId" required>{ints.map((i) => <option key={i.id} value={i.id}>{quals.find((q) => q.id === i.qualificationId)?.code} · {i.name} ({fmtDate(i.startDate)})</option>)}</Select>
          </Field>
          <Field label="Batch">
            <Select name="batchId" required>{bs.map((b) => <option key={b.id} value={b.id}>{ints.find((i) => i.id === b.intakeId)?.name} · {b.name}</option>)}</Select>
          </Field>
          <Field label="Course fee (£)" hint="Leave blank to use the qualification fee"><Input name="fee" type="number" min={0} /></Field>
          <Field label="Link expires after (days)" hint="Configurable 1–60 days"><Input name="expiryDays" type="number" min={1} max={60} defaultValue={7} /></Field>
          <div className="sm:col-span-2"><SubmitButton>Create learner & send welcome email</SubmitButton></div>
        </form>
      </Card>
    </>
  );
}
