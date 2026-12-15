import { eq } from "drizzle-orm";
import { completeRegistration } from "@/actions/auth";
import { AuthShell } from "@/components/auth-shell";
import { Field, Flash, Input, Textarea, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { db } from "@/db";
import { enrolments, qualifications, registrationTokens, users } from "@/db/schema";
import { fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "Complete registration" };

export default async function RegisterPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: SP }) {
  const { token } = await params;
  const sp = await searchParams;
  const [row] = await db
    .select({ t: registrationTokens, u: users })
    .from(registrationTokens)
    .innerJoin(users, eq(users.id, registrationTokens.userId))
    .where(eq(registrationTokens.token, token))
    .limit(1);

  if (!row || row.t.usedAt || row.t.expiresAt < new Date()) {
    const why = !row ? "This registration link is not valid." : row.t.usedAt ? "This registration link has already been used. Please sign in." : "This registration link has expired.";
    return (
      <AuthShell title="Registration link unavailable">
        <p className="text-sm">{why}</p>
        <p className="mt-2 text-sm text-muted">Please contact Admissions and ask for a new link.</p>
      </AuthShell>
    );
  }
  let qual: string | null = null;
  if (row.t.enrolmentId) {
    const [q] = await db.select({ title: qualifications.title }).from(enrolments).innerJoin(qualifications, eq(qualifications.id, enrolments.qualificationId)).where(eq(enrolments.id, row.t.enrolmentId));
    qual = q?.title ?? null;
  }
  return (
    <AuthShell wide title={`Welcome, ${row.u.name}`} subtitle={`${qual ? `Complete your registration for ${qual}. ` : "Activate your account. "}This link expires ${fmtDate(row.t.expiresAt, true)}.`}>
      <Flash sp={sp} />
      <form action={completeRegistration} className="grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="token" value={token} />
        <Field label="Email"><Input value={row.u.email} readOnly disabled /></Field>
        <Field label="Phone"><Input name="phone" type="tel" defaultValue={row.u.phone ?? ""} autoComplete="tel" /></Field>
        <Field label="Create password" hint="Min 8 characters, letters and numbers"><Input name="password" type="password" required minLength={8} autoComplete="new-password" /></Field>
        <Field label="Confirm password"><Input name="confirm" type="password" required minLength={8} autoComplete="new-password" /></Field>
        <Field label="Date of birth"><Input name="dob" type="date" /></Field>
        <Field label="Emergency contact"><Input name="emergency" placeholder="Name and phone number" /></Field>
        <Field label="Address" className="sm:col-span-2"><Textarea name="address" rows={2} autoComplete="street-address" /></Field>
        <label className="flex items-start gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="consent" className="mt-1" required />
          <span>I agree to Inspire London College processing my personal data to deliver my course, in line with the Privacy Notice (UK GDPR). I understand I can request access to or deletion of my data at any time.</span>
        </label>
        <div className="sm:col-span-2"><SubmitButton className="w-full">Activate account</SubmitButton></div>
      </form>
    </AuthShell>
  );
}
