/**
 * Email automation. Every message is rendered from a template, stored in the
 * `emails` outbox (audit trail) and delivered through Resend when
 * RESEND_API_KEY is configured. Without a key the message is recorded as sent
 * in the outbox (development mode). Departments never compose repetitive mail.
 */
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { emails } from "@/db/schema";
import { escapeHtml } from "./utils";

export type EmailTemplate =
  | "welcome"
  | "registration_confirmation"
  | "assignment_due_reminder"
  | "assignment_submitted"
  | "assignment_returned"
  | "assignment_passed"
  | "certificate_ready"
  | "password_reset"
  | "generic";

type Vars = Record<string, string | number | undefined>;
const COLLEGE = "Inspire London College";

const TEMPLATES: Record<EmailTemplate, (v: Vars) => { subject: string; lines: string[]; cta?: [string, string] }> = {
  welcome: (v) => ({
    subject: `Welcome to ${COLLEGE}, ${v.name}`,
    lines: [
      `Congratulations! Admissions has registered you on <b>${v.qualification ?? "your programme"}</b>.`,
      `To activate your learning account, create your password and complete your profile. This secure link expires on <b>${v.expires}</b>.`,
    ],
    cta: ["Complete registration", String(v.link)],
  }),
  registration_confirmation: (v) => ({
    subject: "Your account is active – learning unlocked",
    lines: [`Hi ${v.name}, your registration is complete and your learning portal is now unlocked.`, "Unit 1 is ready for you to begin."],
    cta: ["Start learning", String(v.link)],
  }),
  assignment_due_reminder: (v) => ({
    subject: `Reminder: "${v.assignment}" ${v.when}`,
    lines: [`Hi ${v.name}, this is an automatic reminder that your assignment <b>${v.assignment}</b> is ${v.when}.`, `Due date: <b>${v.due}</b>.`],
    cta: ["Open assignment", String(v.link)],
  }),
  assignment_submitted: (v) => ({
    subject: `Submission received – ${v.assignment}`,
    lines: [`Hi ${v.name}, we have received version ${v.version} of <b>${v.assignment}</b>.`, "It has entered the grading queue and you will be notified when feedback is ready."],
    cta: ["View submission", String(v.link)],
  }),
  assignment_returned: (v) => ({
    subject: `Feedback ready – ${v.assignment} (${v.outcome})`,
    lines: [
      `Hi ${v.name}, your tutor has returned <b>${v.assignment}</b> with the outcome <b>${v.outcome}</b>.`,
      v.resubmitDue ? `You may resubmit before <b>${v.resubmitDue}</b>. The next unit stays locked until the work is passed.` : "Please read the feedback in your portal.",
    ],
    cta: ["Read feedback", String(v.link)],
  }),
  assignment_passed: (v) => ({
    subject: `Well done – you passed ${v.assignment}`,
    lines: [`Hi ${v.name}, great news! You achieved <b>${v.outcome}</b> for <b>${v.assignment}</b>.`, "Your next unit may now be unlocked."],
    cta: ["Continue learning", String(v.link)],
  }),
  certificate_ready: (v) => ({
    subject: "Your certificate is ready to download",
    lines: [`Congratulations ${v.name}! Your certificate for <b>${v.qualification}</b> (No. ${v.certificateNo}) has been issued.`, "It will remain available in your Certificate Vault forever."],
    cta: ["Open certificate vault", String(v.link)],
  }),
  password_reset: (v) => ({
    subject: "Reset your password",
    lines: [`Hi ${v.name}, we received a request to reset your password. This link expires in 1 hour.`, "If you did not request this you can ignore this email."],
    cta: ["Reset password", String(v.link)],
  }),
  generic: (v) => ({ subject: String(v.subject ?? "Notification"), lines: [escapeHtml(String(v.message ?? ""))] }),
};

export function renderEmail(template: EmailTemplate, vars: Vars) {
  const t = TEMPLATES[template](vars);
  const body = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px;color:#0f172a">
  <h2 style="color:#4338ca;margin:0 0 16px">${COLLEGE}</h2>
  ${t.lines.map((l) => `<p style="line-height:1.6">${l}</p>`).join("")}
  ${t.cta ? `<p><a href="${t.cta[1]}" style="display:inline-block;background:#4338ca;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">${t.cta[0]}</a></p>` : ""}
  <p style="color:#64748b;font-size:12px;margin-top:32px">This is an automated message from ${COLLEGE}.</p></div>`;
  return { subject: t.subject, body };
}

export async function queueEmail(template: EmailTemplate, to: { email: string; id?: number }, vars: Vars) {
  const { subject, body } = renderEmail(template, vars);
  const [row] = await db
    .insert(emails)
    .values({ toEmail: to.email, toUserId: to.id, template, subject, body })
    .returning();
  let status = "sent";
  const key = process.env.RESEND_API_KEY;
  if (key) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: process.env.EMAIL_FROM ?? "Inspire London College <no-reply@example.com>", to: [to.email], subject, html: body }),
      });
      if (!res.ok) status = "failed";
    } catch {
      status = "failed";
    }
  }
  await db.update(emails).set({ status, sentAt: status === "sent" ? new Date() : null }).where(eq(emails.id, row.id));
  return row.id;
}
