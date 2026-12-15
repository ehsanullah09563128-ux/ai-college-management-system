import { desc, eq } from "drizzle-orm";
import { markAllRead, markRead } from "@/actions/platform";
import { Card, EmptyState, Flash, PageHeader, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { notifications } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { cn, relTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Notifications" };

export default async function NotificationsPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const rows = await db.select().from(notifications).where(eq(notifications.userId, user.id)).orderBy(desc(notifications.createdAt)).limit(100);
  return (
    <>
      <PageHeader title="Notifications" description="Delivered here in real time and by email. Mobile push is supported by the same event pipeline." actions={<form action={markAllRead}><SubmitButton variant="secondary">Mark all as read</SubmitButton></form>} />
      <Flash sp={sp} />
      {!rows.length ? <EmptyState>No notifications yet.</EmptyState> : (
        <Card className="p-0">
          <ul className="divide-y divide-line">
            {rows.map((n) => (
              <li key={n.id}>
                <form action={markRead}>
                  <input type="hidden" name="id" value={n.id} /><input type="hidden" name="href" value={n.href ?? ""} />
                  <button className="flex w-full items-start gap-3 p-4 text-left hover:bg-soft">
                    <span className={cn("mt-2 h-2 w-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-brand")} aria-label={n.read ? "Read" : "Unread"} />
                    <span className="flex-1"><span className={cn("block text-sm", !n.read && "font-semibold")}>{n.title}</span>{n.body && <span className="block text-sm text-muted">{n.body}</span>}</span>
                    <span className="text-xs text-muted">{relTime(n.createdAt)}</span>
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
