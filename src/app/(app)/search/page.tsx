import Link from "next/link";
import { and, desc, eq, ilike, or } from "drizzle-orm";
import { Card, CardTitle, EmptyState, PageHeader, StatusBadge, type SP } from "@/components/ui";
import { db } from "@/db";
import { assignments, certificates, documents, emails, lessons, notifications, qualifications, units, users } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Search" };

function Group({ title, children, empty }: { title: string; children: React.ReactNode[]; empty?: boolean }) {
  if (empty) return null;
  return <Card className="mb-4"><CardTitle>{title}</CardTitle><ul className="divide-y divide-line text-sm">{children}</ul></Card>;
}

export default async function SearchPage({ searchParams }: { searchParams: SP }) {
  const user = await requireUser();
  const sp = await searchParams;
  const q = (typeof sp.q === "string" ? sp.q : "").trim().slice(0, 80);
  const like = `%${q.replace(/[%_]/g, "")}%`;
  const learner = user.role === "learner";
  const R = q.length >= 2;

  const people = R && (can(user.role, "learners.view") || can(user.role, "admin.users")) ? await db.select().from(users).where(or(ilike(users.name, like), ilike(users.email, like))).limit(8) : [];
  const quals = R ? await db.select().from(qualifications).where(or(ilike(qualifications.title, like), ilike(qualifications.code, like))).limit(6) : [];
  const us = R ? await db.select().from(units).where(or(ilike(units.title, like), ilike(units.code, like))).limit(6) : [];
  const asg = R ? await db.select().from(assignments).where(or(ilike(assignments.title, like), ilike(assignments.brief, like))).limit(6) : [];
  const ls = R && !learner ? await db.select().from(lessons).where(ilike(lessons.title, like)).limit(6) : [];
  const certs = R ? await db.select({ c: certificates, u: users.name }).from(certificates).innerJoin(users, eq(users.id, certificates.learnerId)).where(and(ilike(certificates.certificateNo, like), learner ? eq(certificates.learnerId, user.id) : undefined)).limit(6) : [];
  const mails = R && can(user.role, "emails.view") ? await db.select().from(emails).where(or(ilike(emails.subject, like), ilike(emails.toEmail, like))).orderBy(desc(emails.createdAt)).limit(6) : [];
  const notes = R ? await db.select().from(notifications).where(and(eq(notifications.userId, user.id), or(ilike(notifications.title, like), ilike(notifications.body, like)))).limit(6) : [];
  const docs = R ? await db.select().from(documents).where(and(ilike(documents.filename, like), learner ? eq(documents.ownerId, user.id) : undefined)).limit(6) : [];
  const total = [people, quals, us, asg, ls, certs, mails, notes, docs].reduce((a, r) => a + r.length, 0);

  return (
    <>
      <PageHeader title="Search" description={R ? `${total} result(s) for “${q}”` : "Type at least 2 characters in the search bar."} />
      {R && !total && <EmptyState>No results found.</EmptyState>}
      <Group title="People" empty={!people.length}>{people.map((p) => <li key={p.id} className="flex justify-between py-2"><Link className="hover:underline" href={p.role === "learner" ? `/learners/${p.id}` : "/admin/users"}>{p.name} <span className="text-muted">· {p.email}</span></Link><StatusBadge status={p.role.replace("_", " ")} /></li>)}</Group>
      <Group title="Qualifications" empty={!quals.length}>{quals.map((x) => <li key={x.id} className="py-2">{can(user.role, "qualifications.manage") ? <Link className="hover:underline" href={`/qualifications/${x.id}`}>{x.code} — {x.title}</Link> : <span>{x.code} — {x.title}</span>}</li>)}</Group>
      <Group title="Units" empty={!us.length}>{us.map((x) => <li key={x.id} className="py-2">{learner ? <Link className="hover:underline" href={`/learn/unit/${x.id}`}>{x.code} {x.title}</Link> : <span>{x.code} {x.title}</span>}</li>)}</Group>
      <Group title="Assignments" empty={!asg.length}>{asg.map((x) => <li key={x.id} className="py-2">{learner ? <Link className="hover:underline" href={`/assignments/${x.id}`}>{x.title}</Link> : x.title}</li>)}</Group>
      <Group title="Lessons" empty={!ls.length}>{ls.map((x) => <li key={x.id} className="py-2"><Link className="hover:underline" href={`/content/lessons/${x.id}`}>{x.title}</Link></li>)}</Group>
      <Group title="Certificates" empty={!certs.length}>{certs.map(({ c, u }) => <li key={c.id} className="py-2">{c.certificateNo} · {u} · {fmtDate(c.issuedAt)}</li>)}</Group>
      <Group title="Emails" empty={!mails.length}>{mails.map((m) => <li key={m.id} className="py-2"><Link className="hover:underline" href="/emails">{m.subject}</Link> <span className="text-muted">→ {m.toEmail}</span></li>)}</Group>
      <Group title="Notifications" empty={!notes.length}>{notes.map((m) => <li key={m.id} className="py-2"><Link className="hover:underline" href={m.href ?? "/notifications"}>{m.title}</Link></li>)}</Group>
      <Group title="Documents" empty={!docs.length}>{docs.map((d) => <li key={d.id} className="py-2"><a className="text-brand underline" href={`/api/files/${d.id}`}>{d.filename}</a> <span className="text-muted">· {d.kind}</span></li>)}</Group>
    </>
  );
}
