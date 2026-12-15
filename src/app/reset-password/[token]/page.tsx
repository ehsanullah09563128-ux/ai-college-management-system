import { resetPassword } from "@/actions/auth";
import { AuthShell } from "@/components/auth-shell";
import { Field, Flash, Input, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

export const metadata = { title: "Choose a new password" };

export default async function ResetPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: SP }) {
  const { token } = await params;
  const sp = await searchParams;
  return (
    <AuthShell title="Choose a new password" subtitle="Use at least 8 characters with letters and numbers.">
      <Flash sp={sp} />
      <form action={resetPassword} className="space-y-4">
        <input type="hidden" name="token" value={token} />
        <Field label="New password"><Input name="password" type="password" required minLength={8} autoComplete="new-password" /></Field>
        <Field label="Confirm password"><Input name="confirm" type="password" required minLength={8} autoComplete="new-password" /></Field>
        <SubmitButton className="w-full">Update password</SubmitButton>
      </form>
    </AuthShell>
  );
}
