import Link from "next/link";
import { and, asc, count, desc, eq } from "drizzle-orm";
import { createLead, completeFollowup } from "@/actions/crm";
import { Badge, Card, CardTitle, EmptyState, Field, Flash, Input, PageHeader, Select, Stat, StatusBadge, Details, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { followups, leads, qualifications } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { LEAD_SOURCES, LEAD_STATUSES, labelOf } from "@/lib/types";
import { fmtDate, pct, relTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "CRM & Leads" };

export default async function CrmPage({ searchParams }: { searchParams: SP }) {
  const user = await requirePerm("crm.view");
  const sp = await searchParams;
  const source = typeof sp.source === "string" ? sp.source : "";
  const all = await db.select().from(leads).where(source ? eq(leads.source, source) : undefined).orderBy(desc(leads.updatedAt));
  const quals = await db.select().from(qualifications).orderBy(asc(qualifications.title));
  const due = await db
    .select({ f: followups, l: leads })
    .from(followups)
    .innerJoin(leads, eq(leads.id, followups.leadId))
    .where(and(eq(followups.done, false)))
    .orderBy(asc(followups.dueAt))
    .limit(8);
  const [{ n: total }] = await db.select({ n: count() }).from(leads);
  const converted = all.filter((l) => ["registered", "enrolled"].includes(l.status)).length;
  const manage = can(user.role, "crm.manage");
  const analytics = can(user.role, "crm.analytics");
  const pipeline = LEAD_STATUSES.filter((s) => s.key !== "lost");
  const bySource = LEAD_SOURCES.map((s) => {
    const rows = all.filter((l) => l.source === s.key);
    return { ...s, total: rows.length, converted: rows.filter((l) => ["registered", "enrolled"].includes(l.status)).length };
  });

  return (
    <>
      <PageHeader title="CRM & Leads" description="Track every enquiry from first contact to enrolment." />
      <Flash sp={sp} />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Total leads" value={total} />
        <Stat label={source ? `${labelOf(LEAD_SOURCES, source)} leads` : "Active in pipeline"} value={all.filter((l) => !["enrolled", "lost"].includes(l.status)).length} />
        <Stat label="Converted" value={converted} hint="Registered or enrolled" tone="green" />
        <Stat label="Conversion rate" value={`${pct(converted, all.length)}%`} />
      </div>

      {manage && (
        <div className="mb-6">
          <Details summary="＋ Add new enquiry">
            <form action={createLead} className="grid gap-3 sm:grid-cols-3">
              <Field label="Full name"><Input name="name" required /></Field>
              <Field label="Email"><Input name="email" type="email" /></Field>
              <Field label="Phone"><Input name="phone" type="tel" /></Field>
              <Field label="Marketing source">
                <Select name="source">{LEAD_SOURCES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</Select>
              </Field>
              <Field label="Campaign"><Input name="campaign" placeholder="e.g. Diploma Brand" /></Field>
              <Field label="Referrer (if referral)"><Input name="referrer" /></Field>
              <Field label="Interested in">
                <Select name="qualificationId"><option value="">Not sure yet</option>{quals.map((q) => <option key={q.id} value={q.id}>{q.title}</option>)}</Select>
              </Field>
              <div className="flex items-end"><SubmitButton>Add enquiry</SubmitButton></div>
            </form>
          </Details>
        </div>
      )}

      <div className="mb-3 flex flex-wrap gap-2 text-sm" aria-label="Filter by source">
        <Link href="/crm" className={`rounded-full border px-3 py-1 ${!source ? "border-brand bg-brand/10 text-brand" : "border-line"}`}>All sources</Link>
        {LEAD_SOURCES.map((s) => (
          <Link key={s.key} href={`/crm?source=${s.key}`} className={`rounded-full border px-3 py-1 ${source === s.key ? "border-brand bg-brand/10 text-brand" : "border-line"}`}>{s.label}</Link>
        ))}
      </div>

      <div className="mb-6 grid gap-3 overflow-x-auto pb-2 md:grid-cols-3 xl:grid-cols-6" role="list" aria-label="Lead pipeline">
        {pipeline.map((st) => {
          const items = all.filter((l) => l.status === st.key);
          return (
            <div key={st.key} role="listitem" className="min-w-44 rounded-xl border border-line bg-soft/60 p-2">
              <div className="mb-2 flex items-center justify-between px-1 text-xs font-semibold uppercase tracking-wide text-muted">
                {st.label}<Badge>{items.length}</Badge>
              </div>
              <div className="space-y-2">
                {items.slice(0, 6).map((l) => (
                  <Link key={l.id} href={`/crm/${l.id}`} className="block rounded-lg border border-line bg-card p-2.5 text-sm shadow-sm hover:border-brand">
                    <span className="block font-medium">{l.name}</span>
                    <span className="block text-xs text-muted">{labelOf(LEAD_SOURCES, l.source)} · {relTime(l.updatedAt)}</span>
                  </Link>
                ))}
                {items.length > 6 && <p className="px-1 text-xs text-muted">+{items.length - 6} more</p>}
                {!items.length && <p className="px-1 py-2 text-xs text-muted">No leads</p>}
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle>Upcoming follow-ups</CardTitle>
          {!due.length ? <EmptyState>No follow-ups scheduled.</EmptyState> : (
            <ul className="divide-y divide-line">
              {due.map(({ f, l }) => (
                <li key={f.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <div>
                    <Link href={`/crm/${l.id}`} className="font-medium hover:underline">{l.name}</Link>
                    <p className="text-xs text-muted">{f.note ?? "Follow up"}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge tone={f.dueAt < new Date() ? "red" : "blue"}>{fmtDate(f.dueAt, true)}</Badge>
                    {manage && (
                      <form action={completeFollowup}>
                        <input type="hidden" name="followupId" value={f.id} />
                        <input type="hidden" name="leadId" value="0" />
                        <SubmitButton size="sm" variant="secondary" pendingText="…">Done</SubmitButton>
                      </form>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardTitle>{analytics ? "Conversion by marketing source" : "Leads by source"}</CardTitle>
          <ul className="space-y-3">
            {bySource.filter((s) => s.total > 0).map((s) => (
              <li key={s.key} className="text-sm">
                <div className="flex justify-between"><span>{s.label}</span><span className="text-muted">{s.total} leads{analytics && ` · ${pct(s.converted, s.total)}% converted`}</span></div>
                <div className="mt-1 h-2 rounded-full bg-soft"><div className="h-2 rounded-full bg-brand" style={{ width: `${pct(s.total, Math.max(1, all.length))}%` }} /></div>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="mt-6">
        <CardTitle>All leads</CardTitle>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead><tr className="border-b border-line text-xs uppercase text-muted"><th className="p-2">Name</th><th className="p-2">Source</th><th className="p-2">Status</th><th className="p-2">Updated</th></tr></thead>
            <tbody>
              {all.map((l) => (
                <tr key={l.id} className="border-b border-line/60">
                  <td className="p-2"><Link href={`/crm/${l.id}`} className="font-medium hover:underline">{l.name}</Link><span className="block text-xs text-muted">{l.email}</span></td>
                  <td className="p-2">{labelOf(LEAD_SOURCES, l.source)}{l.campaign && <span className="block text-xs text-muted">{l.campaign}</span>}</td>
                  <td className="p-2"><StatusBadge status={labelOf(LEAD_STATUSES, l.status).toLowerCase()} /></td>
                  <td className="p-2 text-muted">{relTime(l.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
