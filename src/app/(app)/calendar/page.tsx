import Link from "next/link";
import { and, asc, eq, gte, isNull, lt, or } from "drizzle-orm";
import { scheduleLiveClass } from "@/actions/academic";
import { Badge, Card, CardTitle, Details, Field, Flash, Input, PageHeader, Select, Textarea, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { calendarEvents, followups, leads } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { can, ROLE_LABEL } from "@/lib/rbac";
import { getLearnerOverview } from "@/lib/progress";
import { ROLES } from "@/lib/types";
import { cn, fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Calendar" };

type Item = { date: Date; title: string; kind: string; href?: string };
const TONE: Record<string, string> = { deadline: "bg-red-500/15 text-red-700 dark:text-red-300", live_class: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300", meeting: "bg-sky-500/15 text-sky-700 dark:text-sky-300", event: "bg-violet-500/15 text-violet-700 dark:text-violet-300", certificate: "bg-amber-500/20 text-amber-800 dark:text-amber-300", reminder: "bg-slate-500/15", followup: "bg-amber-500/20 text-amber-800 dark:text-amber-300" };

export default async function CalendarPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const m = typeof sp.m === "string" && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : new Date().toISOString().slice(0, 7);
  const [y, mo] = m.split("-").map(Number);
  const first = new Date(y, mo - 1, 1);
  const next = new Date(y, mo, 1);
  const shift = (d: number) => { const t = new Date(y, mo - 1 + d, 1); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}`; };

  const evs = await db.select().from(calendarEvents).where(and(gte(calendarEvents.startsAt, first), lt(calendarEvents.startsAt, next), or(isNull(calendarEvents.audienceRole), eq(calendarEvents.audienceRole, user.role), user.role === "super_admin" ? undefined : isNull(calendarEvents.audienceRole)), or(isNull(calendarEvents.userId), eq(calendarEvents.userId, user.id)))).orderBy(asc(calendarEvents.startsAt));
  const items: Item[] = evs.map((e) => ({ date: e.startsAt, title: e.title, kind: e.type, href: e.link ?? undefined }));
  if (user.role === "learner") {
    const ov = await getLearnerOverview(user.id);
    for (const u of ov?.units ?? []) if (u.assignment && u.dueAt && !u.locked) items.push({ date: u.dueAt, title: `Due: ${u.assignment.title}`, kind: "deadline", href: `/assignments/${u.assignment.id}` });
  }
  if (can(user.role, "crm.manage")) {
    const fu = await db.select({ f: followups, l: leads }).from(followups).innerJoin(leads, eq(leads.id, followups.leadId)).where(and(eq(followups.done, false), gte(followups.dueAt, first), lt(followups.dueAt, next)));
    for (const { f, l } of fu) items.push({ date: f.dueAt, title: `Follow-up: ${l.name}`, kind: "followup", href: `/crm/${l.id}` });
  }
  items.sort((a, b) => a.date.getTime() - b.date.getTime());

  const lead = (first.getDay() + 6) % 7;
  const days = new Date(y, mo, 0).getDate();
  const cells = Array.from({ length: Math.ceil((lead + days) / 7) * 7 }, (_, i) => i - lead + 1);
  const today = new Date();

  return (
    <>
      <PageHeader title="Calendar" description="Deadlines, live classes, meetings, events and reminders." actions={<div className="flex items-center gap-2"><Link className="rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-soft" href={`/calendar?m=${shift(-1)}`}>←</Link><span className="min-w-36 text-center font-medium">{first.toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</span><Link className="rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-soft" href={`/calendar?m=${shift(1)}`}>→</Link></div>} />
      <Flash sp={sp} />
      {can(user.role, "calendar.manage") && (
        <div className="mb-6">
          <Details summary="＋ Add event / live class / meeting">
            <form action={scheduleLiveClass} className="grid gap-3 sm:grid-cols-3">
              <Field label="Title"><Input name="title" required /></Field>
              <Field label="Type"><Select name="type"><option value="live_class">Live class</option><option value="meeting">Meeting</option><option value="event">Event</option><option value="reminder">Staff reminder</option><option value="certificate">Certificate deadline</option></Select></Field>
              <Field label="Starts"><Input name="startsAt" type="datetime-local" required /></Field>
              <Field label="Audience"><Select name="audience"><option value="">Everyone</option>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</Select></Field>
              <Field label="Meeting link"><Input name="link" type="url" placeholder="https://…" /></Field>
              <Field label="Description"><Textarea name="description" rows={1} /></Field>
              <div><SubmitButton>Add to calendar</SubmitButton></div>
            </form>
          </Details>
        </div>
      )}
      <Card className="overflow-x-auto p-0">
        <div className="grid min-w-[700px] grid-cols-7 border-b border-line text-center text-xs font-semibold uppercase tracking-wide text-muted">{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="p-2">{d}</div>)}</div>
        <div className="grid min-w-[700px] grid-cols-7">
          {cells.map((d, i) => {
            const inMonth = d >= 1 && d <= days;
            const dayItems = inMonth ? items.filter((x) => x.date.getDate() === d) : [];
            const isToday = inMonth && today.getFullYear() === y && today.getMonth() === mo - 1 && today.getDate() === d;
            return (
              <div key={i} className={cn("min-h-24 border-b border-r border-line/60 p-1.5", !inMonth && "bg-soft/50")}>
                {inMonth && <span className={cn("mb-1 inline-grid h-6 w-6 place-items-center rounded-full text-xs", isToday && "bg-brand text-brand-fg")}>{d}</span>}
                {dayItems.map((x, j) => { const cls = cn("mb-1 block truncate rounded px-1.5 py-0.5 text-[11px]", TONE[x.kind] ?? TONE.event); return x.href ? <a key={j} href={x.href} title={x.title} className={cls}>{x.title}</a> : <span key={j} title={x.title} className={cls}>{x.title}</span>; })}
              </div>
            );
          })}
        </div>
      </Card>
      <Card className="mt-6">
        <CardTitle>This month</CardTitle>
        <ul className="divide-y divide-line text-sm">{items.map((x, i) => <li key={i} className="flex items-center justify-between gap-2 py-2"><span>{x.href ? <a className="hover:underline" href={x.href}>{x.title}</a> : x.title}</span><span className="flex items-center gap-2 text-muted"><Badge>{x.kind.replace("_", " ")}</Badge>{fmtDate(x.date, true)}</span></li>)}{!items.length && <li className="py-2 text-muted">Nothing scheduled.</li>}</ul>
      </Card>
    </>
  );
}
