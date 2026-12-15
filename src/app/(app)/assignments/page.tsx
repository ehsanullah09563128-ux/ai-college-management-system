import { Lock } from "lucide-react";
import { Card, EmptyState, LinkButton, PageHeader, StatusBadge, Table } from "@/components/ui";
import { requireLearner } from "@/lib/auth";
import { getLearnerOverview } from "@/lib/progress";
import { fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Assignments" };

export default async function AssignmentsPage() {
  const user = await requireLearner();
  const ov = await getLearnerOverview(user.id);
  const rows = ov?.units.filter((u) => u.assignment) ?? [];
  return (
    <>
      <PageHeader title="Assignments" description="Briefs, deadlines, submissions and feedback for every unit." />
      {!rows.length ? <EmptyState>No assignments yet.</EmptyState> : (
        <Card>
          <Table head={["Unit", "Assignment", "Due", "Status", "Outcome", ""]}>
            {rows.map((u) => (
              <tr key={u.unit.id}>
                <td>{u.unit.code}</td>
                <td className="font-medium">{u.assignment!.title}</td>
                <td>{fmtDate(u.dueAt)}{u.dueAt && u.dueAt < new Date() && u.assignmentStatus === "not_submitted" && <span className="ml-1 text-xs text-red-600">overdue</span>}</td>
                <td>{u.locked ? <span className="inline-flex items-center gap-1 text-xs text-muted"><Lock size={12} />Locked</span> : <StatusBadge status={u.assignmentStatus} />}</td>
                <td>{u.latest?.grade ? <StatusBadge status={u.latest.grade.outcome} /> : "—"}</td>
                <td className="text-right">{!u.locked && <LinkButton size="sm" variant="secondary" href={`/assignments/${u.assignment!.id}`}>Open</LinkButton>}</td>
              </tr>
            ))}
          </Table>
        </Card>
      )}
    </>
  );
}
