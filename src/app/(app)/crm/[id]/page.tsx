import { notFound } from "next/navigation";
import { asc, desc, eq } from "drizzle-orm";
import { addContact, addFollowup, completeFollowup, forwardToAdmissions, updateLeadStatus } from "@/actions/crm";
import { Card, CardTitle, EmptyState, Field, Flash, Input, LinkButton, PageHeader, Select, StatusBadge, Textarea, Badge, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { followups, leadContacts, leads, qualifications, users } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { LEAD_SOURCES, LEAD_STATUSES, labelOf } from "@/lib/types";
import { fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default async function LeadPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const user = await requirePerm("crm.view");
  const { id } = await params;
  const sp = await searchParams;
  const [lead] = await db.select().from(leads).where(eq(leads.id, Number(id)));
  if (!lead) notFound();
  const history = await db.select({ c: leadContacts, by: users.name }).from(leadContacts).leftJoin(users, eq(users.id, leadContacts.byUserId)).where(eq(leadContacts.leadId, lead.id)).orderBy(desc(leadContacts.createdAt));
  const fups = await db.select().from(followups).where(eq(followups.leadId, lead.id)).orderBy(asc(followups.dueAt));
  const [qual] = lead.qualificationId ? await db.select().from(qualifications).where(eq(qualifications.id, lead.qualificationId)) : [];
  const manage = can(user.role, "crm.manage");
  const idx = LEAD_STATUSES.findIndex((s) => s.key === lead.status);

  return (
    <>
      <PageHeader
        title={lead.name}
        description={[lead.email, lead.phone].filter(Boolean).join(" · ")}
        actions={
          <>
            {can(user.role, "admissions.manage") && !lead.learnerId && <LinkButton href={`/admissions/new?leadId=${lead.id}`}>Register learner</LinkButton>}
            {manage && lead.status !== "admission_requested" && ["new", "contacted", "interested"].includes(lead.status) && (
              <form action={forwardToAdmissions}><input type="hidden" name="leadId" value={lead.id} /><SubmitButton>Forward to Admissions</SubmitButton></form>
            )}
          </>
        }
      />
      <Flash sp={sp} />
      <ol className="mb-6 flex flex-wrap gap-2 text-xs" aria-label="Pipeline stage">
        {LEAD_STATUSES.filter((s) => s.key !== "lost").map((s, i) => (
          <li key={s.key} className={`rounded-full border px-3 py-1 ${i <= idx && lead.status !== "lost" ? "border-brand bg-brand text-brand-fg" : "border-line text-muted"}`}>{s.label}</li>
        ))}
        {lead.status === "lost" && <li className="rounded-full bg-red-600 px-3 py-1 text-white">Lost</li>}
      </ol>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardTitle>Communication history</CardTitle>
            {manage && (
              <form action={addContact} className="mb-4 grid gap-2 sm:grid-cols-[140px_1fr_auto]">
                <input type="hidden" name="leadId" value={lead.id} />
                <Select name="channel" aria-label="Channel"><option value="call">Call</option><option value="email">Email</option><option value="sms">SMS</option><option value="whatsapp">WhatsApp</option><option value="meeting">Meeting</option><option value="note">Note</option></Select>
                <Input name="summary" placeholder="What was discussed?" aria-label="Summary" required />
                <SubmitButton>Log</SubmitButton>
              </form>
            )}
            {!history.length ? <EmptyState>No contact yet.</EmptyState> : (
              <ol className="space-y-3 border-l border-line pl-4">
                {history.map(({ c, by }) => (
                  <li key={c.id} className="relative text-sm">
                    <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand" aria-hidden />
                    <p><Badge>{c.channel}</Badge> {c.summary}</p>
                    <p className="text-xs text-muted">{by ?? "System"} · {fmtDate(c.createdAt, true)}</p>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardTitle>Details</CardTitle>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-muted">Status</dt><dd><StatusBadge status={lead.status} /></dd></div>
              <div className="flex justify-between"><dt className="text-muted">Source</dt><dd>{labelOf(LEAD_SOURCES, lead.source)}</dd></div>
              {lead.campaign && <div className="flex justify-between"><dt className="text-muted">Campaign</dt><dd>{lead.campaign}</dd></div>}
              {lead.referrer && <div className="flex justify-between"><dt className="text-muted">Referred by</dt><dd>{lead.referrer}</dd></div>}
              <div className="flex justify-between"><dt className="text-muted">Interested in</dt><dd className="text-right">{qual?.title ?? "—"}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">Created</dt><dd>{fmtDate(lead.createdAt)}</dd></div>
            </dl>
            {manage && (
              <form action={updateLeadStatus} className="mt-4 flex gap-2">
                <input type="hidden" name="leadId" value={lead.id} />
                <Select name="status" defaultValue={lead.status} aria-label="Lead status">{LEAD_STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</Select>
                <SubmitButton variant="secondary">Update</SubmitButton>
              </form>
            )}
          </Card>
          <Card>
            <CardTitle>Follow-ups</CardTitle>
            {manage && (
              <form action={addFollowup} className="mb-3 space-y-2">
                <input type="hidden" name="leadId" value={lead.id} />
                <Field label="When"><Input type="datetime-local" name="dueAt" required /></Field>
                <Field label="Note"><Textarea name="note" rows={2} /></Field>
                <SubmitButton variant="secondary">Schedule</SubmitButton>
              </form>
            )}
            <ul className="space-y-2 text-sm">
              {fups.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-2">
                  <span className={f.done ? "text-muted line-through" : ""}>{fmtDate(f.dueAt, true)} — {f.note ?? "Follow up"}</span>
                  {!f.done && manage && (
                    <form action={completeFollowup}><input type="hidden" name="followupId" value={f.id} /><input type="hidden" name="leadId" value={lead.id} /><SubmitButton size="sm" variant="ghost" pendingText="…">✓</SubmitButton></form>
                  )}
                </li>
              ))}
              {!fups.length && <li className="text-muted">None scheduled.</li>}
            </ul>
          </Card>
        </div>
      </div>
    </>
  );
}
