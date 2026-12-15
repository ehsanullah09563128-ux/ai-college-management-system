import { asc } from "drizzle-orm";
import { Card, PageHeader } from "@/components/ui";
import { db } from "@/db";
import { permissions, rolePermissions, roles } from "@/db/schema";
import { requirePerm } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "Roles & Permissions" };

export default async function RolesPage() {
  await requirePerm("admin.users");
  const rs = await db.select().from(roles);
  const ps = await db.select().from(permissions).orderBy(asc(permissions.key));
  const rp = await db.select().from(rolePermissions);
  return (
    <>
      <PageHeader title="Roles & permissions" description="Every server action and page re-checks these permissions — hiding a menu item is never the only protection." />
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="border-b border-line text-left"><th className="p-2">Permission</th>{rs.map((r) => <th key={r.key} scope="col" className="p-2 text-center text-xs font-medium"><span className="[writing-mode:vertical-rl] rotate-180">{r.name}</span></th>)}</tr></thead>
          <tbody>
            {ps.map((p) => (
              <tr key={p.key} className="border-b border-line/60">
                <td className="p-2"><code className="text-xs">{p.key}</code><p className="text-xs text-muted">{p.description}</p></td>
                {rs.map((r) => <td key={r.key} className="p-2 text-center">{rp.some((x) => x.role === r.key && x.permission === p.key) ? <span aria-label="Allowed" className="text-emerald-600">●</span> : <span aria-label="Denied" className="text-muted/40">·</span>}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
