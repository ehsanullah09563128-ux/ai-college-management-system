import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { and, eq } from "drizzle-orm";
import { LessonPlayer, type PlayerLesson } from "@/components/lesson-player";
import { db } from "@/db";
import { lessonProgress, lessons, units } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { can } from "@/lib/rbac";
import { unitAccess } from "@/lib/progress";

export const dynamic = "force-dynamic";

export default async function LessonPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ preview?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  await searchParams;
  const [row] = await db.select({ l: lessons, u: units }).from(lessons).innerJoin(units, eq(units.id, lessons.unitId)).where(eq(lessons.id, Number(id)));
  if (!row) notFound();
  const { l, u } = row;
  const isLearner = user.role === "learner";
  if (!isLearner && !can(user.role, "content.view")) redirect("/dashboard?error=You+do+not+have+access+to+that+area");
  if (isLearner) {
    const { allowed } = await unitAccess(user.id, u.id);
    if (!allowed || l.status !== "published") redirect("/learn?error=That+lesson+is+locked");
  }
  const [prog] = isLearner ? await db.select().from(lessonProgress).where(and(eq(lessonProgress.learnerId, user.id), eq(lessonProgress.lessonId, l.id))) : [];
  // Strip answers: they are verified server-side when the learner submits.
  const player: PlayerLesson = {
    id: l.id, title: l.title, objectives: l.objectives, glossary: l.glossary, flashcards: l.flashcards, revisionNotes: l.revisionNotes, passMark: l.passMark,
    steps: l.steps.map((s) => ({ id: s.id, type: s.type, title: s.title, html: s.html, questions: s.questions?.map((q) => ({ id: q.id, kind: q.kind, prompt: q.prompt, options: q.options })) })),
  };
  const back = isLearner ? `/learn/unit/${u.id}` : `/content/lessons/${l.id}`;
  return (
    <>
      <div className="mb-5">
        <Link href={back} className="text-sm text-muted hover:text-brand">← {isLearner ? u.title : "Back to editor"}</Link>
        <h1 className="mt-1 text-2xl font-semibold">{l.title}</h1>
        {!isLearner && <p className="mt-1 text-sm text-amber-600">Preview mode — progress is not recorded.</p>}
      </div>
      <LessonPlayer lesson={player} initialStep={prog && !prog.completed ? prog.currentStep : 0} initialResponses={prog?.responses ?? {}} preview={!isLearner} backHref={back} />
    </>
  );
}
