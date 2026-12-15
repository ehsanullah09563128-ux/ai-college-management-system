import { desc } from "drizzle-orm";
import { Badge, Card, PageHeader, StatusBadge } from "@/components/ui";
import { db } from "@/db";
import { emails } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Email Outbox" };

export default async function EmailsPage() {
  await requirePerm("emails.view");
  const rows = await db.select().from(emails).orderBy(desc(emails.createdAt)).limit(60);
  return (
    <>
      <PageHeader title="Email outbox" description={`All automated emails are generated from templates and logged here. Provider: ${process.env.RESEND_API_KEY ? "Resend" : "development outbox (set RESEND_API_KEY to deliver)"}.`} />
      <div className="space-y-3">
        {rows.map((m) => (
          <Card key={m.id} className="p-0">
            <details>
              <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 p-4 text-sm">
                <span><b>{m.subject}</b><span className="block text-xs text-muted">to {m.toEmail} · {fmtDate(m.createdAt, true)}</span></span>
                <span className="flex gap-2"><Badge tone="violet">{m.template.replace(/_/g, " ")}</Badge><StatusBadge status={m.status} /></span>
              </summary>
              <iframe title={`Preview of ${m.subject}`} sandbox="" srcDoc={m.body} className="h-80 w-full border-t border-line bg-white" />
            </details>
          </Card>
        ))}
      </div>
    </>
  );
}
