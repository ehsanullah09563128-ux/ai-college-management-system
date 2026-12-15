import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Card, PageHeader, ProgressBar, StatusBadge, Table } from "@/components/ui";
import { db } from "@/db";
import { enrolments, qualifications, users } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { getOverview } from "@/lib/progress";
import { fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Learners" };

export default async function LearnersPage() {
  await requirePerm("learners.view");
  const rows = await db
    .select({ e: enrolments, u: users, q: qualifications })
    .from(enrolments)
    .innerJoin(users, eq(users.id, enrolments.learnerId))
    .innerJoin(qualifications, eq(qualifications.id, enrolments.qualificationId))
    .orderBy(desc(enrolments.createdAt));
  const withProgress = await Promise.all(rows.map(async (r) => ({ ...r, ov: r.e.status === "active" || r.e.status === "completed" ? await getOverview(r.e, r.q) : null })));
  return (
    <>
      <PageHeader title="Learners" description="Progress dashboard across all enrolled learners." />
      <Card>
        <Table head={["Learner", "Qualification", "Status", "Progress", "Est. completion", "Last login"]}>
          {withProgress.map(({ e, u, q, ov }) => (
            <tr key={e.id}>
              <td><Link href={`/learners/${u.id}`} className="font-medium hover:underline">{u.name}</Link><p className="text-xs text-muted">{u.email}</p></td>
              <td>{q.code}</td>
              <td><StatusBadge status={e.status} /></td>
              <td className="w-48">{ov ? <><ProgressBar value={ov.percent} /><span className="text-xs text-muted">{ov.percent}%</span></> : "—"}</td>
              <td>{ov?.completed ? "Completed" : fmtDate(ov?.etaDate)}</td>
              <td className="text-muted">{fmtDate(u.lastLoginAt)}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
