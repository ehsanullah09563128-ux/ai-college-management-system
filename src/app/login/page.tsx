import Link from "next/link";
import { redirect } from "next/navigation";
import { login } from "@/actions/auth";
import { AuthShell } from "@/components/auth-shell";
import { Field, Flash, Input, type SP } from "@/components/ui";
import { SubmitButton } from "@/components/submit-button";
import { getCurrentUser } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/rbac";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, DEMO_REGISTRATION_TOKEN, ensureSeeded } from "@/lib/seed";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: SP }) {
  await ensureSeeded();
  if (await getCurrentUser()) redirect("/dashboard");
  const sp = await searchParams;
  const demo = process.env.DEMO_MODE !== "false";
  return (
    <AuthShell title="Sign in" subtitle="Access your college workspace or learning portal.">
      <Flash sp={sp} />
      <form action={login} className="space-y-4">
        <Field label="Email"><Input name="email" type="email" required autoComplete="email" /></Field>
        <Field label="Password"><Input name="password" type="password" required autoComplete="current-password" /></Field>
        <SubmitButton className="w-full" pendingText="Signing in…">Sign in</SubmitButton>
      </form>
      <p className="mt-4 text-center text-sm"><Link href="/forgot-password" className="text-brand hover:underline">Forgot your password?</Link></p>
      {demo && (
        <div className="mt-6 border-t border-line pt-5">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Demo accounts (one click)</p>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map((a) => (
              <form key={a.email} action={login}>
                <input type="hidden" name="email" value={a.email} />
                <input type="hidden" name="password" value={DEMO_PASSWORD} />
                <button className="w-full rounded-lg border border-line px-2 py-2 text-left text-xs hover:bg-soft">
                  <span className="block font-medium">{ROLE_LABEL[a.role]}</span>
                  <span className="block truncate text-muted">{a.name}</span>
                </button>
              </form>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted">
            Demo registration link: <Link className="text-brand underline" href={`/register/${DEMO_REGISTRATION_TOKEN}`}>/register/{DEMO_REGISTRATION_TOKEN}</Link>
          </p>
        </div>
      )}
    </AuthShell>
  );
}
