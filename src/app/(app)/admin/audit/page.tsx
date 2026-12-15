import { desc, eq } from "drizzle-orm";
import { Card, CardTitle, PageHeader, Table } from "@/components/ui";
import { db } from "@/db";
import { activities, auditLogs, users } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Audit & Activity" };

export default async function AuditPage() {
  await requirePerm("admin.audit");
  const logs = await db.select({ a: auditLogs, u: users.name }).from(auditLogs).leftJoin(users, eq(users.id, auditLogs.userId)).orderBy(desc(auditLogs.createdAt)).limit(100);
  const acts = await db.select({ a: activities, u: users.name }).from(activities).leftJoin(users, eq(users.id, activities.userId)).orderBy(desc(activities.createdAt)).limit(30);
  return (
    <>
      <PageHeader title="Audit & activity" description="Immutable record of security-relevant actions (logins, grading, downloads, role changes) for GDPR accountability." />
      <Card className="mb-6">
        <CardTitle>Audit log</CardTitle>
        <Table head={["When", "User", "Action", "Entity", "Details", "IP"]}>
          {logs.map(({ a, u }) => <tr key={a.id}><td className="whitespace-nowrap text-muted">{fmtDate(a.createdAt, true)}</td><td>{u ?? "—"}</td><td><code className="text-xs">{a.action}</code></td><td>{a.entity}{a.entityId && ` #${a.entityId}`}</td><td className="max-w-64 truncate text-xs text-muted">{a.meta ? JSON.stringify(a.meta) : ""}</td><td className="text-xs text-muted">{a.ip}</td></tr>)}
        </Table>
      </Card>
      <Card>
        <CardTitle>Activity stream</CardTitle>
        <ul className="space-y-1.5 text-sm">{acts.map(({ a, u }) => <li key={a.id}><span className="text-muted">{fmtDate(a.createdAt, true)}</span> · {u ?? "system"} — {a.text}</li>)}</ul>
      </Card>
    </>
  );
}
