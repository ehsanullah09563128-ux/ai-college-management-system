import Link from "next/link";
import { requestPasswordReset } from "@/actions/auth";
import { AuthShell } from "@/components/auth-shell";
import { Field, Flash, Input, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";

export const metadata = { title: "Forgot password" };

export default async function ForgotPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  return (
    <AuthShell title="Reset your password" subtitle="We'll email you a secure link valid for one hour.">
      <Flash sp={sp} />
      <form action={requestPasswordReset} className="space-y-4">
        <Field label="Email"><Input name="email" type="email" required /></Field>
        <SubmitButton className="w-full">Send reset link</SubmitButton>
      </form>
      <p className="mt-4 text-center text-sm"><Link href="/login" className="text-brand hover:underline">Back to sign in</Link></p>
    </AuthShell>
  );
}
