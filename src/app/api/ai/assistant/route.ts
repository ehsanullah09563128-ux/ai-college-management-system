import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { lessons } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { answerFromContent, lessonText, type Passage } from "@/lib/ai";
import { getLearnerOverview } from "@/lib/progress";
import { rateLimit } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

/** Learner AI assistant — strictly grounded in the learner's unlocked, published course content. */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!rateLimit(`ai:${user.id}`, 20, 60_000).ok) return Response.json({ error: "Slow down a little." }, { status: 429 });
  const body = await req.json().catch(() => ({}));
  const question = String(body.question ?? "").slice(0, 500);
  const lessonId = body.lessonId ? Number(body.lessonId) : null;
  if (!question.trim()) return Response.json({ error: "Question required" }, { status: 400 });

  let unitIds: number[] = [];
  if (user.role === "learner") {
    const ov = await getLearnerOverview(user.id);
    unitIds = ov?.units.filter((u) => !u.locked).map((u) => u.unit.id) ?? [];
  }
  if (!unitIds.length) return Response.json({ answer: "No course content is available to you yet.", sources: [], grounded: false });
  const rows = await db.select().from(lessons).where(and(inArray(lessons.unitId, unitIds), eq(lessons.status, "published")));
  const ordered = lessonId ? [...rows.filter((l) => l.id === lessonId), ...rows.filter((l) => l.id !== lessonId)] : rows;
  const corpus: Passage[] = ordered.map((l) => ({
    title: l.title,
    text: `${lessonText(l.steps)}\n${l.glossary.map((g) => `${g.term}: ${g.definition}`).join("\n")}`,
  }));
  return Response.json(await answerFromContent(question, corpus));
}
