import { desc, eq } from "drizzle-orm";
import { createAnnouncement } from "@/actions/platform";
import { Card, Details, Field, Flash, Input, PageHeader, Textarea, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { announcements, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Announcements" };

export default async function AnnouncementsPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const rows = await db.select({ a: announcements, by: users.name }).from(announcements).leftJoin(users, eq(users.id, announcements.createdBy)).orderBy(desc(announcements.createdAt));
  return (
    <>
      <PageHeader title="Announcements" description="News and updates from the college." />
      <Flash sp={sp} />
      {can(user.role, "announcements.manage") && (
        <div className="mb-6"><Details summary="＋ New announcement"><form action={createAnnouncement} className="space-y-3"><Field label="Title"><Input name="title" required /></Field><Field label="Message"><Textarea name="body" rows={4} required /></Field><SubmitButton>Publish to all learners</SubmitButton></form></Details></div>
      )}
      <div className="space-y-4">
        {rows.map(({ a, by }) => (
          <Card key={a.id}><h2 className="font-semibold">{a.title}</h2><p className="text-xs text-muted">{by} · {fmtDate(a.createdAt)}</p><p className="mt-2 whitespace-pre-wrap text-sm">{a.body}</p></Card>
        ))}
      </div>
    </>
  );
}
