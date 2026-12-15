import { desc, eq } from "drizzle-orm";
import { advanceClaim, issueCertificate } from "@/actions/assessment";
import { Card, CardTitle, EmptyState, Flash, Input, PageHeader, Stat, StatusBadge, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { certificateApplications, certificates, enrolments, qualifications, users } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Claims & Certification" };

const STAGES = ["applied", "verified", "awarding_body", "approved", "issued"];

export default async function ClaimsPage({ searchParams }: { searchParams: SP }) {
  await requirePerm("claims.manage");
  const sp = await searchParams;
  const rows = await db
    .select({ a: certificateApplications, u: users, q: qualifications, e: enrolments })
    .from(certificateApplications)
    .innerJoin(users, eq(users.id, certificateApplications.learnerId))
    .innerJoin(enrolments, eq(enrolments.id, certificateApplications.enrolmentId))
    .innerJoin(qualifications, eq(qualifications.id, enrolments.qualificationId))
    .orderBy(desc(certificateApplications.appliedAt));
  const certs = await db.select().from(certificates);
  return (
    <>
      <PageHeader title="Claims & Certification" description="Verify completion, obtain awarding body approval, then upload and issue the certificate." />
      <Flash sp={sp} />
      <div className="mb-6 grid gap-3 sm:grid-cols-4">
        <Stat label="New applications" value={rows.filter((r) => r.a.status === "applied").length} />
        <Stat label="In verification / awarding body" value={rows.filter((r) => ["verified", "awarding_body", "approved"].includes(r.a.status)).length} />
        <Stat label="Issued" value={rows.filter((r) => r.a.status === "issued").length} tone="green" />
        <Stat label="Certificates on record" value={certs.length} />
      </div>
      {!rows.length ? <EmptyState>No certificate applications yet.</EmptyState> : (
        <div className="space-y-4">
          {rows.map(({ a, u, q }) => (
            <Card key={a.id}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="font-semibold">{u.name}</h2><p className="text-sm text-muted">{q.title} · applied {fmtDate(a.appliedAt)}</p></div>
                <StatusBadge status={a.status} />
              </div>
              <ol className="mt-4 flex flex-wrap gap-2 text-xs" aria-label="Claim workflow">
                {STAGES.map((s, i) => <li key={s} className={`rounded-full border px-3 py-1 ${i <= STAGES.indexOf(a.status) ? "border-brand bg-brand text-brand-fg" : "border-line text-muted"}`}>{s.replace("_", " ")}</li>)}
              </ol>
              {a.status !== "issued" && a.status !== "rejected" && (
                <div className="mt-4 flex flex-wrap items-end gap-3">
                  {a.status !== "approved" && (
                    <form action={advanceClaim} className="flex flex-wrap items-end gap-2">
                      <input type="hidden" name="applicationId" value={a.id} />
                      <input type="hidden" name="action" value={a.status === "applied" ? "verify" : a.status === "verified" ? "send" : "approve"} />
                      <Input name="notes" placeholder="Notes (optional)" className="w-56" aria-label="Notes" />
                      <SubmitButton>{a.status === "applied" ? "Verify completion" : a.status === "verified" ? "Submit to awarding body" : "Record awarding body approval"}</SubmitButton>
                    </form>
                  )}
                  {a.status === "approved" && (
                    <form action={issueCertificate} className="flex flex-wrap items-end gap-2">
                      <input type="hidden" name="applicationId" value={a.id} />
                      <Input name="file" type="file" required accept=".pdf,.png,.jpg,.jpeg" className="h-auto py-2" aria-label="Certificate file" />
                      <SubmitButton pendingText="Uploading…">Upload & issue certificate</SubmitButton>
                    </form>
                  )}
                  <form action={advanceClaim}><input type="hidden" name="applicationId" value={a.id} /><input type="hidden" name="action" value="reject" /><SubmitButton variant="ghost" confirm="Reject this claim?">Reject</SubmitButton></form>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
