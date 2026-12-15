import { desc, eq, inArray } from "drizzle-orm";
import { applyForCertificate } from "@/actions/learning";
import { Badge, Card, CardTitle, EmptyState, Flash, LinkButton, PageHeader, StatusBadge, Table, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { assignments, certificateApplications, certificates, documents, grades, qualifications, submissions, units } from "@/db/schema";
import { requireLearner } from "@/lib/auth";
import { getLearnerOverview } from "@/lib/progress";
import { fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Certificate Vault" };

const STAGES = ["applied", "verified", "awarding_body", "approved", "issued"];

export default async function VaultPage({ searchParams }: { searchParams: SP }) {
  const user = await requireLearner();
  const sp = await searchParams;
  const ov = await getLearnerOverview(user.id);
  const certs = await db.select({ c: certificates, q: qualifications, d: documents }).from(certificates).innerJoin(qualifications, eq(qualifications.id, certificates.qualificationId)).leftJoin(documents, eq(documents.id, certificates.documentId)).where(eq(certificates.learnerId, user.id));
  const [app] = await db.select().from(certificateApplications).where(eq(certificateApplications.learnerId, user.id)).orderBy(desc(certificateApplications.appliedAt)).limit(1);
  const subs = await db.select({ s: submissions, a: assignments, u: units }).from(submissions).innerJoin(assignments, eq(assignments.id, submissions.assignmentId)).innerJoin(units, eq(units.id, assignments.unitId)).where(eq(submissions.learnerId, user.id)).orderBy(desc(submissions.submittedAt));
  const gs = subs.length ? await db.select().from(grades).where(inArray(grades.submissionId, subs.map((s) => s.s.id))) : [];

  return (
    <>
      <PageHeader title="Certificate Vault" description="Your certificates, transcript, feedback and assignment history — available permanently." actions={<LinkButton variant="secondary" href="/certificates/transcript">View transcript</LinkButton>} />
      <Flash sp={sp} />
      <Card className="mb-6">
        <CardTitle>Certificates</CardTitle>
        {certs.length ? certs.map(({ c, q, d }) => (
          <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-4">
            <div><p className="font-semibold">{q.title}</p><p className="text-sm text-muted">No. {c.certificateNo} · issued {fmtDate(c.issuedAt)}</p></div>
            {d && <a href={`/api/files/${d.id}`} className="inline-flex h-10 items-center rounded-lg bg-brand px-4 text-sm font-medium text-brand-fg">⬇ Download certificate</a>}
          </div>
        )) : app ? (
          <div>
            <p className="mb-3 text-sm">Your application is <StatusBadge status={app.status} />. We will notify you at every stage.</p>
            <ol className="flex flex-wrap gap-2 text-xs">{STAGES.map((s, i) => <li key={s} className={`rounded-full border px-3 py-1 ${i <= STAGES.indexOf(app.status) ? "border-brand bg-brand text-brand-fg" : "border-line text-muted"}`}>{s.replace("_", " ")}</li>)}</ol>
          </div>
        ) : ov?.completed ? (
          <form action={applyForCertificate}><p className="mb-3 text-sm">🎉 You have completed every unit. Apply for your certificate and the Claims team will take it from here.</p><SubmitButton>Apply for certificate</SubmitButton></form>
        ) : <EmptyState>Complete all units to apply for your certificate{ov ? ` (${ov.percent}% done)` : ""}.</EmptyState>}
      </Card>
      <Card>
        <CardTitle>Assignment history & feedback</CardTitle>
        {!subs.length ? <EmptyState>No submissions yet.</EmptyState> : (
          <Table head={["Unit", "Assignment", "Attempt", "Submitted", "Outcome", "Feedback"]}>
            {subs.map(({ s, a, u }) => {
              const g = gs.find((x) => x.submissionId === s.id);
              return (
                <tr key={s.id}>
                  <td>{u.code}</td><td>{a.title}</td><td>v{s.version} {s.isLate && <Badge tone="red">late</Badge>}</td><td>{fmtDate(s.submittedAt)}</td>
                  <td>{g ? <StatusBadge status={g.outcome} /> : <StatusBadge status="submitted" />}</td>
                  <td className="max-w-xs text-xs text-muted">{g?.feedback.slice(0, 120)}{g && g.feedback.length > 120 && "…"}</td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>
    </>
  );
}
