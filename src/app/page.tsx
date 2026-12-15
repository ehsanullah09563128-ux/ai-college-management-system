import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { LinkButton } from "@/components/ui";
import { FadeIn } from "@/components/motion";
import { ThemeToggle } from "@/components/shell";

export const dynamic = "force-dynamic";

const MODULES = [
  ["CRM & Marketing", "Capture leads from Google Ads, Meta and referrals, track the pipeline and measure conversion."],
  ["Admissions", "Register learners, assign qualification, batch and intake, and issue expiring secure registration links."],
  ["Content Studio", "Upload a structured Word document and get an interactive Coursera-style lesson. No PowerPoint."],
  ["Qualification Builder", "Configure qualifications, units, outcomes, criteria, lessons, assignments and unlock rules."],
  ["Learning Portal", "Sequential unit unlocking, progress tracking, deadlines, feedback and an AI tutor restricted to course content."],
  ["Grading & QA", "Grading queue, feedback, annotated uploads, refer / resubmission workflow and quality assurance."],
  ["Claims & Certification", "Application, verification, awarding-body approval and a permanent certificate vault."],
  ["Reports & Finance", "Completion, grading time, conversion, department productivity and revenue analytics."],
];
const FLOW = ["Enquiry", "Admission", "Registration", "Learning", "Assessment", "Claim", "Certificate"];

export default async function Home() {
  const user = await getCurrentUser();
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
        <div className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand font-bold text-brand-fg">I</span>
          <span className="font-semibold">Inspire London College</span>
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <LinkButton href={user ? "/dashboard" : "/login"}>{user ? "Open dashboard" : "Sign in"}</LinkButton>
        </div>
      </header>
      <main id="main">
        <section className="mx-auto max-w-6xl px-5 pb-16 pt-14 text-center">
          <FadeIn>
            <p className="mx-auto mb-4 w-fit rounded-full border border-line bg-card px-3 py-1 text-xs font-medium text-muted">AI-powered College ERP + LMS</p>
            <h1 className="mx-auto max-w-3xl text-4xl font-semibold leading-tight tracking-tight sm:text-5xl">
              From first enquiry to certificate — one connected platform.
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-lg text-muted">
              Automate every department, turn Word documents into interactive lessons, and give learners a modern, guided learning experience.
            </p>
            <div className="mt-8 flex justify-center gap-3">
              <LinkButton href={user ? "/dashboard" : "/login"}>{user ? "Go to dashboard" : "Try the live demo"}</LinkButton>
              <LinkButton href="#modules" variant="secondary">Explore modules</LinkButton>
            </div>
          </FadeIn>
        </section>
        <section aria-label="Learner journey" className="mx-auto max-w-6xl px-5">
          <ol className="flex flex-wrap items-center justify-center gap-2 text-sm">
            {FLOW.map((f, i) => (
              <li key={f} className="flex items-center gap-2">
                <span className="rounded-full border border-line bg-card px-4 py-1.5 font-medium">{f}</span>
                {i < FLOW.length - 1 && <span aria-hidden className="text-muted">→</span>}
              </li>
            ))}
          </ol>
        </section>
        <section id="modules" className="mx-auto grid max-w-6xl gap-4 px-5 py-16 sm:grid-cols-2 lg:grid-cols-4">
          {MODULES.map(([t, d], i) => (
            <FadeIn key={t} delay={i * 0.04}>
              <div className="h-full rounded-xl border border-line bg-card p-5">
                <h2 className="font-semibold">{t}</h2>
                <p className="mt-2 text-sm text-muted">{d}</p>
              </div>
            </FadeIn>
          ))}
        </section>
      </main>
      <footer className="border-t border-line py-6 text-center text-sm text-muted">
        © {new Date().getFullYear()} Inspire London College · <Link href="/login" className="underline">Sign in</Link>
      </footer>
    </div>
  );
}
