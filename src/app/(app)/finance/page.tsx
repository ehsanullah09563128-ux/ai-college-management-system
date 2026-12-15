import { desc, eq } from "drizzle-orm";
import { recordPayment } from "@/actions/platform";
import { Card, CardTitle, Flash, Input, PageHeader, Select, Stat, StatusBadge, Table, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { payments, users } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { fmtDate, money } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Finance" };

export default async function FinancePage({ searchParams }: { searchParams: SP }) {
  await requirePerm("finance.manage");
  const sp = await searchParams;
  const rows = await db.select({ p: payments, u: users }).from(payments).innerJoin(users, eq(users.id, payments.learnerId)).orderBy(desc(payments.createdAt));
  const sum = (f: (x: (typeof rows)[number]) => boolean) => rows.filter(f).reduce((a, r) => a + r.p.amount, 0);
  return (
    <>
      <PageHeader title="Finance" description="Learner fees, payments and outstanding balances. (Payment gateway integration point.)" />
      <Flash sp={sp} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3"><Stat label="Collected" value={money(sum((r) => r.p.status === "paid"))} tone="green" /><Stat label="Due" value={money(sum((r) => r.p.status === "due"))} /><Stat label="Overdue" value={money(sum((r) => r.p.status === "overdue"))} tone="red" /></div>
      <Card>
        <CardTitle>Payments</CardTitle>
        <Table head={["Learner", "Amount", "Status", "Due / paid", "Reference", ""]}>
          {rows.map(({ p, u }) => (
            <tr key={p.id}>
              <td className="font-medium">{u.name}</td><td>{money(p.amount)}</td><td><StatusBadge status={p.status} /></td>
              <td className="text-muted">{p.status === "paid" ? fmtDate(p.paidAt) : fmtDate(p.dueAt)}</td><td className="text-xs text-muted">{p.reference ?? "—"}</td>
              <td>{p.status !== "paid" && <form action={recordPayment} className="flex gap-1"><input type="hidden" name="paymentId" value={p.id} /><Select name="method" className="h-8 w-32" aria-label="Method"><option value="bank_transfer">Bank transfer</option><option value="card">Card</option><option value="cash">Cash</option></Select><Input name="reference" placeholder="Ref" className="h-8 w-24" aria-label="Reference" /><SubmitButton size="sm" variant="secondary" pendingText="…">Mark paid</SubmitButton></form>}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
