/**
 * Automatic deadline reminders: 7 days, 3 days, 1 day and overdue.
 * Idempotent through notification dedupe keys, so it is safe to run hourly.
 */
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { enrolments, qualifications, users } from "@/db/schema";
import { getOverview } from "./progress";
import { notifyUser } from "./notify";
import { queueEmail } from "./emails";
import { fmtDate } from "./utils";

export async function runReminders(origin: string) {
  const rows = await db
    .select({ e: enrolments, q: qualifications, u: users })
    .from(enrolments)
    .innerJoin(qualifications, eq(qualifications.id, enrolments.qualificationId))
    .innerJoin(users, eq(users.id, enrolments.learnerId))
    .where(eq(enrolments.status, "active"));
  let sent = 0;
  for (const { e, q, u } of rows) {
    const ov = await getOverview(e, q);
    for (const st of ov.units) {
      if (!st.assignment || st.locked) continue;
      if (st.assignmentStatus !== "not_submitted" && st.assignmentStatus !== "refer") continue;
      const due = st.assignmentStatus === "refer" && st.latest?.grade?.resubmitDueAt ? st.latest.grade.resubmitDueAt : st.dueAt;
      if (!due) continue;
      const left = Math.ceil((due.getTime() - Date.now()) / 86400000);
      const bucket = left < 0 ? "overdue" : left <= 1 ? "1" : left <= 3 ? "3" : left <= 7 ? "7" : null;
      if (!bucket) continue;
      const when = bucket === "overdue" ? "now overdue" : `due in ${left <= 0 ? "less than a day" : `${left} day(s)`}`;
      const fresh = await notifyUser(u.id, {
        title: bucket === "overdue" ? `Overdue: ${st.assignment.title}` : `Due soon: ${st.assignment.title}`,
        body: `Deadline ${fmtDate(due)} — ${when}`,
        href: `/assignments/${st.assignment.id}`,
        type: "deadline",
        dedupeKey: `due:${st.assignment.id}:${u.id}:${bucket}:${st.latest?.submission.version ?? 0}`,
      });
      if (fresh) {
        await queueEmail("assignment_due_reminder", { email: u.email, id: u.id }, { name: u.name, assignment: st.assignment.title, when, due: fmtDate(due), link: `${origin}/assignments/${st.assignment.id}` });
        sent++;
      }
    }
  }
  return sent;
}
