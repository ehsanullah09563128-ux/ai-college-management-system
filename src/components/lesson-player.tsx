"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronLeft, ChevronRight, Lock } from "lucide-react";
import { checkAnswers, completeLesson, saveLessonProgress, type CheckResult } from "@/actions/learning";
import { STEP_LABEL, type Flashcard, type GlossaryItem, type StepType } from "@/lib/types";
import { cn } from "@/lib/utils";

type PQuestion = { id: string; kind: "mcq" | "tf"; prompt: string; options: string[] };
export type PlayerStep = { id: string; type: StepType; title: string; html?: string; questions?: PQuestion[] };
export type PlayerLesson = {
  id: number; title: string; objectives: string[]; steps: PlayerStep[]; glossary: GlossaryItem[]; flashcards: Flashcard[]; revisionNotes: string | null; passMark: number;
};

const RESPONSE_STEPS: StepType[] = ["activity", "reflection", "case_study"];

export function LessonPlayer({ lesson, initialStep, initialResponses, preview, backHref }: {
  lesson: PlayerLesson; initialStep: number; initialResponses: Record<string, string>; preview: boolean; backHref: string;
}) {
  const [idx, setIdx] = useState(Math.min(initialStep, Math.max(0, lesson.steps.length - 1)));
  const [reached, setReached] = useState(Math.min(initialStep, Math.max(0, lesson.steps.length - 1)));
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [results, setResults] = useState<Record<string, CheckResult>>({});
  const [responses, setResponses] = useState(initialResponses);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const step = lesson.steps[idx];
  const last = idx === lesson.steps.length - 1;
  const result = step ? results[step.id] : undefined;
  const isQ = !!step?.questions?.length;
  const allAnswered = isQ && step.questions!.every((q) => answers[q.id] !== undefined);
  const blocked = isQ && step.type === "quiz" ? !result?.passed : isQ ? !result : false;

  const go = (n: number) => {
    setError("");
    setIdx(n);
    setReached((r) => Math.max(r, n));
    if (!preview) start(() => { void saveLessonProgress(lesson.id, n, responses); });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const check = () => start(async () => {
    const r = await checkAnswers(lesson.id, step.id, answers);
    setResults((p) => ({ ...p, [step.id]: r }));
  });
  const retry = () => {
    const ids = new Set(step.questions!.map((q) => q.id));
    setAnswers((a) => Object.fromEntries(Object.entries(a).filter(([k]) => !ids.has(k))));
    setResults((p) => { const n = { ...p }; delete n[step.id]; return n; });
  };
  const finish = () => start(async () => {
    const r = await completeLesson(lesson.id);
    if (!r.ok) setError(r.error ?? "Could not complete the lesson.");
    else setDone(true);
  });

  if (!step) return <p>This lesson has no content yet.</p>;
  if (done) {
    return (
      <motion.div initial={{ scale: 0.95, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="mx-auto max-w-lg rounded-2xl border border-line bg-card p-10 text-center">
        <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-full bg-emerald-500/15 text-emerald-600"><Check size={28} /></div>
        <h2 className="text-xl font-semibold">Lesson complete!</h2>
        <p className="mt-2 text-sm text-muted">Great work finishing “{lesson.title}”.</p>
        <Link href={backHref} className="mt-6 inline-flex h-10 items-center rounded-lg bg-brand px-5 text-sm font-medium text-brand-fg">Continue</Link>
      </motion.div>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
      <nav aria-label="Lesson steps" className="lg:sticky lg:top-20 lg:self-start">
        <ol className="flex gap-2 overflow-x-auto pb-2 lg:flex-col lg:gap-1 lg:overflow-visible">
          {lesson.steps.map((s, i) => {
            const locked = i > reached && !preview;
            return (
              <li key={s.id} className="shrink-0">
                <button
                  disabled={locked}
                  aria-current={i === idx ? "step" : undefined}
                  onClick={() => go(i)}
                  className={cn("flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm", i === idx ? "bg-brand/10 font-medium text-brand" : "hover:bg-soft disabled:opacity-50 disabled:hover:bg-transparent")}
                >
                  <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[10px]", i < idx || i < reached ? "border-emerald-500 bg-emerald-500 text-white" : "border-line")}>
                    {locked ? <Lock size={10} /> : i < idx ? <Check size={11} /> : i + 1}
                  </span>
                  <span className="whitespace-nowrap lg:whitespace-normal">{s.title}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>

      <div className="min-w-0">
        <div className="mb-3 h-1.5 rounded-full bg-soft"><motion.div className="h-full rounded-full bg-brand" animate={{ width: `${((idx + 1) / lesson.steps.length) * 100}%` }} /></div>
        <AnimatePresence mode="wait">
          <motion.article key={step.id} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.2 }} className="rounded-2xl border border-line bg-card p-6 sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-wider text-brand">{STEP_LABEL[step.type]} · Step {idx + 1} of {lesson.steps.length}</p>
            <h2 className="mt-1 text-2xl font-semibold">{step.title}</h2>

            {idx === 0 && lesson.objectives.length > 0 && (
              <div className="mt-4 rounded-xl bg-soft p-4">
                <p className="text-sm font-semibold">By the end of this lesson you will:</p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{lesson.objectives.map((o) => <li key={o}>{o}</li>)}</ul>
              </div>
            )}
            {step.html && <div className="prose-lesson mt-4" dangerouslySetInnerHTML={{ __html: step.html }} />}

            {RESPONSE_STEPS.includes(step.type) && (
              <div className="mt-5">
                <label htmlFor={`r-${step.id}`} className="text-sm font-medium">{step.type === "reflection" ? "Your reflection" : step.type === "activity" ? "Your answer / working" : "Your analysis (optional)"}</label>
                <textarea
                  id={`r-${step.id}`}
                  rows={5}
                  value={responses[step.id] ?? ""}
                  onChange={(e) => setResponses((r) => ({ ...r, [step.id]: e.target.value }))}
                  onBlur={() => !preview && void saveLessonProgress(lesson.id, idx, responses)}
                  className="mt-1.5 w-full rounded-lg border border-line bg-card p-3 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
                  placeholder="Write your thoughts here — saved automatically."
                />
              </div>
            )}

            {isQ && (
              <div className="mt-5 space-y-6">
                {step.questions!.map((q, qi) => {
                  const r = result?.results.find((x) => x.id === q.id);
                  return (
                    <fieldset key={q.id} disabled={!!result}>
                      <legend className="text-sm font-semibold">{qi + 1}. {q.prompt}</legend>
                      <div className="mt-2 space-y-2">
                        {q.options.map((o, oi) => {
                          const chosen = answers[q.id] === oi;
                          const correct = r && r.answer === oi;
                          const wrong = r && chosen && !r.correct;
                          return (
                            <label key={oi} className={cn("flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-sm transition-colors", chosen ? "border-brand bg-brand/5" : "border-line hover:bg-soft", correct && "border-emerald-500 bg-emerald-500/10", wrong && "border-red-500 bg-red-500/10")}>
                              <input type="radio" name={q.id} checked={chosen} onChange={() => setAnswers((a) => ({ ...a, [q.id]: oi }))} className="accent-[var(--brand)]" />
                              {o}
                            </label>
                          );
                        })}
                      </div>
                      {r && <p className={cn("mt-2 text-sm", r.correct ? "text-emerald-600" : "text-red-600")} role="status">{r.correct ? "Correct." : "Not quite."} {r.explanation}</p>}
                    </fieldset>
                  );
                })}
                {result && (
                  <p role="status" className={cn("rounded-lg p-3 text-sm font-medium", result.passed || step.type !== "quiz" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-red-500/10 text-red-700 dark:text-red-300")}>
                    You scored {result.score}%.{step.type === "quiz" && (result.passed ? " Quiz passed!" : ` You need ${lesson.passMark}% to continue.`)}
                  </p>
                )}
              </div>
            )}
            {error && <p role="alert" className="mt-4 text-sm text-red-600">{error}</p>}

            <div className="mt-8 flex items-center justify-between gap-3">
              <button onClick={() => go(idx - 1)} disabled={idx === 0 || pending} className="inline-flex h-10 items-center gap-1 rounded-lg border border-line px-4 text-sm hover:bg-soft disabled:opacity-40"><ChevronLeft size={16} />Back</button>
              <div className="flex gap-2">
                {isQ && !result && <button onClick={check} disabled={!allAnswered || pending} className="inline-flex h-10 items-center rounded-lg bg-brand px-5 text-sm font-medium text-brand-fg disabled:opacity-50">{pending ? "Checking…" : "Check answers"}</button>}
                {isQ && result && step.type === "quiz" && !result.passed && <button onClick={retry} className="inline-flex h-10 items-center rounded-lg bg-brand px-5 text-sm font-medium text-brand-fg">Try again</button>}
                {(!isQ || result) && !blocked && (
                  last ? (
                    <button onClick={preview ? () => setDone(true) : finish} disabled={pending} className="inline-flex h-10 items-center rounded-lg bg-brand px-5 text-sm font-medium text-brand-fg disabled:opacity-50">{pending ? "Saving…" : "Finish lesson"}</button>
                  ) : (
                    <button onClick={() => go(idx + 1)} disabled={pending} className="inline-flex h-10 items-center gap-1 rounded-lg bg-brand px-5 text-sm font-medium text-brand-fg disabled:opacity-50">Continue<ChevronRight size={16} /></button>
                  )
                )}
              </div>
            </div>
          </motion.article>
        </AnimatePresence>
        <StudyTools lesson={lesson} />
      </div>
    </div>
  );
}

function StudyTools({ lesson }: { lesson: PlayerLesson }) {
  const [tab, setTab] = useState<"glossary" | "cards" | "notes" | "ask">("glossary");
  const [flip, setFlip] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [chat, setChat] = useState<{ q: string; a: string; sources?: string[] }[]>([]);
  const [busy, setBusy] = useState(false);
  const ask = async () => {
    if (!q.trim()) return;
    setBusy(true);
    const question = q;
    setQ("");
    const res = await fetch("/api/ai/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, lessonId: lesson.id }) });
    const j = await res.json();
    setChat((c) => [...c, { q: question, a: j.answer ?? j.error ?? "Something went wrong.", sources: j.sources }]);
    setBusy(false);
  };
  const tabs = [["glossary", "Glossary"], ["cards", "Flashcards"], ["notes", "Revision notes"], ["ask", "Ask AI tutor"]] as const;
  return (
    <section aria-label="Study tools" className="mt-6 rounded-2xl border border-line bg-card p-5">
      <div role="tablist" className="mb-4 flex flex-wrap gap-1">
        {tabs.map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn("rounded-lg px-3 py-1.5 text-sm", tab === k ? "bg-brand/10 font-medium text-brand" : "hover:bg-soft")}>{l}</button>
        ))}
      </div>
      {tab === "glossary" && (lesson.glossary.length ? <dl className="grid gap-3 sm:grid-cols-2">{lesson.glossary.map((g) => <div key={g.term} className="rounded-lg bg-soft p-3 text-sm"><dt className="font-semibold">{g.term}</dt><dd className="text-muted">{g.definition}</dd></div>)}</dl> : <p className="text-sm text-muted">No glossary for this lesson.</p>)}
      {tab === "cards" && (lesson.flashcards.length ? <div className="grid gap-3 sm:grid-cols-2">{lesson.flashcards.map((f, i) => <button key={i} onClick={() => setFlip(flip === i ? null : i)} className="min-h-24 rounded-lg border border-line bg-soft p-4 text-left text-sm hover:border-brand" aria-label="Flip flashcard">{flip === i ? <span>{f.back}</span> : <span className="font-medium">{f.front}</span>}</button>)}</div> : <p className="text-sm text-muted">No flashcards yet.</p>)}
      {tab === "notes" && <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed">{lesson.revisionNotes || "No revision notes yet."}</pre>}
      {tab === "ask" && (
        <div>
          <div className="mb-3 max-h-72 space-y-3 overflow-y-auto" aria-live="polite">
            {!chat.length && <p className="text-sm text-muted">Ask anything about your course content. The tutor only answers from your lessons.</p>}
            {chat.map((c, i) => (
              <div key={i} className="text-sm"><p className="font-medium">You: {c.q}</p><p className="mt-1 whitespace-pre-wrap rounded-lg bg-soft p-3">{c.a}</p>{!!c.sources?.length && <p className="mt-1 text-xs text-muted">Sources: {c.sources.join(", ")}</p>}</div>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); void ask(); }} className="flex gap-2">
            <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Your question" placeholder="e.g. What is controlling in management?" className="h-10 flex-1 rounded-lg border border-line bg-card px-3 text-sm" />
            <button disabled={busy} className="h-10 rounded-lg bg-brand px-4 text-sm font-medium text-brand-fg disabled:opacity-50">{busy ? "…" : "Ask"}</button>
          </form>
        </div>
      )}
    </section>
  );
}
