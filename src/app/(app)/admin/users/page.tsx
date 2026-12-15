import { desc, ne } from "drizzle-orm";
import { createStaff, setUserStatus } from "@/actions/platform";
import { Card, CardTitle, Field, Flash, Input, PageHeader, Select, StatusBadge, Table, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { users } from "@/db/schema";
import { requirePerm } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/rbac";
import { ROLES } from "@/lib/types";
import { fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Users" };

export default async function UsersPage({ searchParams }: { searchParams: SP }) {
  const me = await requirePerm("admin.users");
  const sp = await searchParams;
  const rows = await db.select().from(users).where(ne(users.role, "learner")).orderBy(desc(users.createdAt));
  return (
    <>
      <PageHeader title="Staff users" description="Invite staff, assign roles and disable access. Learners are managed through Admissions." />
      <Flash sp={sp} />
      <Card className="mb-6">
        <CardTitle>Invite staff member</CardTitle>
        <form action={createStaff} className="grid gap-3 sm:grid-cols-4">
          <Field label="Name"><Input name="name" required /></Field><Field label="Email"><Input name="email" type="email" required /></Field>
          <Field label="Role"><Select name="role">{ROLES.filter((r) => r !== "learner").map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select></Field>
          <div className="flex items-end"><SubmitButton>Send invitation</SubmitButton></div>
        </form>
      </Card>
      <Card>
        <Table head={["Name", "Role", "Status", "Last login", ""]}>
          {rows.map((u) => (
            <tr key={u.id}>
              <td><p className="font-medium">{u.name}</p><p className="text-xs text-muted">{u.email}</p></td><td>{ROLE_LABEL[u.role]}</td><td><StatusBadge status={u.status} /></td><td className="text-muted">{fmtDate(u.lastLoginAt)}</td>
              <td>{u.id !== me.id && <form action={setUserStatus}><input type="hidden" name="id" value={u.id} /><input type="hidden" name="status" value={u.status === "disabled" ? "active" : "disabled"} /><SubmitButton size="sm" variant="ghost" pendingText="…" confirm={u.status === "disabled" ? undefined : `Disable ${u.name}?`}>{u.status === "disabled" ? "Enable" : "Disable"}</SubmitButton></form>}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
