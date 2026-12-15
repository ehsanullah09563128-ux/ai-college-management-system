import Link from "next/link";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { rejectRegistration, resendRegistration } from "@/actions/admissions";
import { Badge, Card, CardTitle, EmptyState, Flash, LinkButton, PageHeader, Stat, StatusBadge, Table, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { activities, enrolments, leads, qualifications, registrationTokens, users } from "@/db/schema";
import { getOrigin, requirePerm } from "@/lib/auth";
import { fmtDate, relTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admissions" };

export default async function AdmissionsPage({ searchParams }: { searchParams: SP }) {
  await requirePerm("admissions.manage");
  const sp = await searchParams;
  const filter = typeof sp.status === "string" ? sp.status : "all";
  const rows = await db
    .select({ e: enrolments, u: users, q: qualifications })
    .from(enrolments)
    .innerJoin(users, eq(users.id, enrolments.learnerId))
    .innerJoin(qualifications, eq(qualifications.id, enrolments.qualificationId))
    .orderBy(desc(enrolments.createdAt));
  const tokens = await db.select().from(registrationTokens).where(and(isNull(registrationTokens.usedAt), gt(registrationTokens.expiresAt, new Date())));
  const origin = await getOrigin();
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const pending = rows.filter((r) => r.e.registrationStatus === "pending");
  const completed = rows.filter((r) => r.e.registrationStatus === "completed");
  const rejected = rows.filter((r) => r.e.registrationStatus === "rejected");
  const shown = filter === "all" ? rows : rows.filter((r) => r.e.registrationStatus === filter);
  const recent = await db.select().from(activities).where(eq(activities.type, "admissions")).orderBy(desc(activities.createdAt)).limit(6);
  const waiting = await db.select().from(leads).where(eq(leads.status, "admission_requested")).orderBy(desc(leads.forwardedAt));
  const quals = await db.select().from(qualifications);

  return (
    <>
      <PageHeader title="Admissions" description="Register learners, issue secure registration links and track onboarding." actions={<LinkButton href="/admissions/new">＋ Register learner</LinkButton>} />
      <Flash sp={sp} />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Today's registrations" value={rows.filter((r) => r.e.createdAt >= today).length} />
        <Stat label="Pending registrations" value={pending.length} />
        <Stat label="Completed registrations" value={completed.length} tone="green" />
        <Stat label="Rejected registrations" value={rejected.length} tone={rejected.length ? "red" : undefined} />
      </div>
      <div className="mb-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardTitle>Awaiting admission (from CRM)</CardTitle>
          {!waiting.length ? <EmptyState>No forwarded enquiries.</EmptyState> : (
            <ul className="divide-y divide-line text-sm">
              {waiting.map((l) => (
                <li key={l.id} className="flex items-center justify-between py-2.5">
                  <span><Link href={`/crm/${l.id}`} className="font-medium hover:underline">{l.name}</Link> <span className="text-muted">· {l.email}</span></span>
                  <LinkButton size="sm" variant="secondary" href={`/admissions/new?leadId=${l.id}`}>Register</LinkButton>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardTitle>Qualification statistics</CardTitle>
          <ul className="space-y-2 text-sm">
            {quals.map((q) => {
              const r = rows.filter((x) => x.q.id === q.id);
              return <li key={q.id}><p className="font-medium">{q.title}</p><p className="text-xs text-muted">{r.length} total · {r.filter((x) => x.e.status === "active").length} active · {r.filter((x) => x.e.registrationStatus === "pending").length} pending</p></li>;
            })}
          </ul>
          <h3 className="mb-2 mt-5 text-sm font-semibold">Recent activity</h3>
          <ul className="space-y-1.5 text-sm text-muted">{recent.map((a) => <li key={a.id}>{a.text} · {relTime(a.createdAt)}</li>)}</ul>
        </Card>
      </div>
      <Card>
        <CardTitle
          action={
            <div className="flex gap-1 text-xs">
              {["all", "pending", "completed", "rejected"].map((f) => (
                <Link key={f} href={`/admissions?status=${f}`} className={`rounded-full border px-3 py-1 capitalize ${filter === f ? "border-brand bg-brand/10 text-brand" : "border-line"}`}>{f}</Link>
              ))}
            </div>
          }
        >
          Registrations
        </CardTitle>
        <Table head={["Learner", "Qualification", "Status", "Registration link", "Actions"]}>
          {shown.map(({ e, u, q }) => {
            const tk = tokens.find((t) => t.enrolmentId === e.id);
            return (
              <tr key={e.id}>
                <td><p className="font-medium">{u.name}</p><p className="text-xs text-muted">{u.email}</p></td>
                <td>{q.code}<p className="text-xs text-muted">{fmtDate(e.createdAt)}</p></td>
                <td><StatusBadge status={e.registrationStatus} /></td>
                <td className="max-w-64 text-xs">
                  {e.registrationStatus === "pending" ? (tk ? <><code className="break-all">{origin}/register/{tk.token}</code><p className="text-muted">Expires {fmtDate(tk.expiresAt, true)}</p></> : <Badge tone="red">Link expired</Badge>) : "—"}
                </td>
                <td>
                  {e.registrationStatus === "pending" || e.registrationStatus === "rejected" ? (
                    <div className="flex gap-1.5">
                      <form action={resendRegistration}>
                        <input type="hidden" name="enrolmentId" value={e.id} />
                        <SubmitButton size="sm" variant="secondary" pendingText="…">{e.registrationStatus === "rejected" ? "Reopen" : "New link"}</SubmitButton>
                      </form>
                      {e.registrationStatus === "pending" && (
                        <form action={rejectRegistration}>
                          <input type="hidden" name="enrolmentId" value={e.id} />
                          <SubmitButton size="sm" variant="ghost" confirm="Reject this registration and revoke the link?" pendingText="…">Reject</SubmitButton>
                        </form>
                      )}
                    </div>
                  ) : <Link className="text-sm text-brand hover:underline" href={`/learners/${u.id}`}>View</Link>}
                </td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}
