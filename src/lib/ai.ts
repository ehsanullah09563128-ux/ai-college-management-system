/**
 * AI services. Every feature works offline with deterministic NLP heuristics
 * (extractive summarisation, cloze question generation, keyword glossary …).
 * When OPENAI_API_KEY is set, conversational features (explain / tutor) are
 * upgraded with an LLM, still grounded in course content only.
 */
import type { Flashcard, GlossaryItem, Question, Step } from "./types";
import { randomCode } from "./utils";

const STOP = new Set(
  "about above after again against because before being below between both could does doing down during each from further have having here himself into itself just more most myself once only other over same should some such than that their them then there these they this those through under until very were what when where which while with would your yours will shall also many much like make made uses used using can may might must their there which within without across often every".split(" "),
);

export function stripHtml(html: string) {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/(p|div|li|h[1-6]|tr)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

export const lessonText = (steps: Step[]) =>
  steps.filter((s) => s.html && s.type !== "additional_reading").map((s) => stripHtml(s.html ?? "")).join("\n");

const tokens = (t: string) => t.toLowerCase().match(/[a-z][a-z'-]{3,}/g) ?? [];

export function keywords(text: string, n = 10): string[] {
  const freq = new Map<string, number>();
  for (const w of tokens(text)) if (w.length >= 5 && !STOP.has(w)) freq.set(w, (freq.get(w) ?? 0) + 1);
  return [...freq.entries()].sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, n).map(([w]) => w);
}

export function sentences(text: string) {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 40 && s.length <= 240 && !s.endsWith("?"));
}

const shuffle = <T,>(a: T[]) => {
  const r = [...a];
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const wordRe = (k: string) => new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");

function pickSentences(text: string, kws: string[]) {
  const used = new Set<string>();
  const out: { s: string; k: string }[] = [];
  for (const k of kws) {
    const s = sentences(text).find((x) => wordRe(k).test(x) && !used.has(x));
    if (s) {
      used.add(s);
      out.push({ s, k });
    }
  }
  return out;
}

export function generateMcq(text: string, n = 5): Question[] {
  const kws = keywords(text, 24);
  return pickSentences(text, kws)
    .slice(0, n)
    .map(({ s, k }) => {
      const match = s.match(wordRe(k))![0];
      const distract = shuffle(kws.filter((x) => x !== k)).slice(0, 3).map((d) => (match[0] === match[0].toUpperCase() ? cap(d) : d));
      const options = shuffle([match, ...distract]);
      return {
        id: randomCode(6),
        kind: "mcq" as const,
        prompt: `Complete the statement: "${s.replace(wordRe(k), "_____")}"`,
        options,
        answer: options.indexOf(match),
        explanation: `Source statement: ${s}`,
      };
    });
}

export function generateTrueFalse(text: string, n = 4): Question[] {
  const kws = keywords(text, 24);
  return pickSentences(text, kws)
    .slice(0, n)
    .map(({ s, k }, i) => {
      const makeFalse = i % 2 === 1;
      const other = kws.find((x) => x !== k && !wordRe(x).test(s));
      const stmt = makeFalse && other ? s.replace(wordRe(k), other) : s;
      const isTrue = !(makeFalse && other);
      return {
        id: randomCode(6),
        kind: "tf" as const,
        prompt: stmt,
        options: ["True", "False"],
        answer: isTrue ? 0 : 1,
        explanation: isTrue ? "This statement matches the course material." : `Original statement: ${s}`,
      };
    });
}

export const generateQuiz = (text: string, n = 6) => [...generateMcq(text, Math.ceil(n * 0.6)), ...generateTrueFalse(text, Math.floor(n * 0.4))];

export function generateGlossary(text: string, n = 8): GlossaryItem[] {
  return pickSentences(text, keywords(text, n * 3))
    .slice(0, n)
    .map(({ s, k }) => ({ term: cap(k), definition: s }));
}

export function generateSummary(text: string, n = 4): string[] {
  const kw = new Set(keywords(text, 15));
  const sents = sentences(text);
  const scored = sents.map((s, i) => ({ s, i, score: tokens(s).filter((w) => kw.has(w)).length / Math.sqrt(s.length) }));
  return scored.sort((a, b) => b.score - a.score).slice(0, n).sort((a, b) => a.i - b.i).map((x) => x.s);
}

export const generateFlashcards = (text: string, glossary?: GlossaryItem[]): Flashcard[] =>
  (glossary?.length ? glossary : generateGlossary(text, 8)).map((g) => ({ front: `What is meant by "${g.term}"?`, back: g.definition }));

export function generateObjectives(text: string, title: string): string[] {
  const kws = keywords(text, 5);
  const verbs = ["Explain", "Describe", "Identify", "Apply", "Evaluate"];
  return kws.map((k, i) => `${verbs[i % verbs.length]} the role of ${k} within ${title.toLowerCase()}`);
}

export function generateRevisionNotes(text: string): string {
  const sum = generateSummary(text, 6);
  const kws = keywords(text, 8).map(cap).join(", ");
  return `Key terms: ${kws}\n\n${sum.map((s) => `• ${s}`).join("\n")}`;
}

export function generateTutorNotes(title: string, steps: Step[]): string {
  const kws = keywords(lessonText(steps), 4).map(cap);
  const timing = steps.map((s) => `• ${s.title}: ${s.questions ? 5 + s.questions.length : 8} min`).join("\n");
  return [
    `Tutor notes — ${title}`,
    "",
    "Suggested timing",
    timing,
    "",
    "Discussion prompts",
    ...kws.map((k) => `• Ask learners to give a real workplace example of ${k}.`),
    "",
    "Common misconceptions",
    `• Learners often confuse ${kws[0] ?? "key terms"} with related concepts — check understanding using the knowledge check.`,
    "",
    "Assessment link: encourage learners to reference this lesson's examples in their unit assignment.",
  ].join("\n");
}

export function suggestImages(text: string): string[] {
  const k = keywords(text, 5).map(cap);
  return [
    ...k.slice(0, 3).map((x) => `Photograph or illustration showing "${x}" in a realistic workplace setting`),
    k.length > 1 ? `Annotated diagram showing the relationship between ${k[0]} and ${k[1]}` : "Annotated diagram of the main concept",
    "Infographic summarising the three most important take-aways",
  ];
}

export function suggestSmartArt(text: string): string[] {
  const t = text.toLowerCase();
  const out: string[] = [];
  if (/\b(step|first|then|next|finally|process|stage)\b/.test(t)) out.push("Basic Process → render as a horizontal step timeline with numbered stages");
  if (/\b(versus|compare|comparison|difference|whereas|contrast)\b/.test(t)) out.push("Comparison (Venn / Balance) → two-column comparison table with shared overlap");
  if (/\b(hierarchy|level|structure|reports to|tier)\b/.test(t)) out.push("Hierarchy → organisation-style tree chart");
  if (/\b(cycle|continuous|loop|repeat|review)\b/.test(t)) out.push("Cycle → circular diagram with arrows between phases");
  if (/\b(benefit|factor|advantage|principle|key point)\b/.test(t)) out.push("Vertical Bullet List → icon cards with one key point each");
  if (!out.length) out.push("Vertical Bullet List → convert the key points into icon cards", "Basic Matrix → 2×2 grid for categorising concepts");
  return out;
}

export function improveContent(l: { title: string; objectives: string[]; steps: Step[]; glossary: GlossaryItem[] }): string[] {
  const out: string[] = [];
  const has = (t: string) => l.steps.some((s) => s.type === t);
  if (!l.objectives.length) out.push("Add learning objectives so learners know what they will achieve.");
  if (!has("introduction")) out.push("Add an Introduction section to set context before the first topic.");
  if (!has("example")) out.push("Add at least one worked Example to make abstract ideas concrete.");
  if (!has("activity")) out.push("Add an interactive Activity to increase engagement.");
  if (!has("case_study")) out.push("Add a Case Study to connect theory to practice.");
  if (!has("reflection")) out.push("Add a Reflection prompt to encourage deeper thinking.");
  const qCount = l.steps.reduce((a, s) => a + (s.questions?.length ?? 0), 0);
  if (qCount < 4) out.push(`Only ${qCount} assessed question(s) found — aim for at least 5 across knowledge check and quiz.`);
  if (!l.glossary.length) out.push("Generate a glossary for the key terms.");
  const all = l.steps.map((s) => s.html ?? "").join(" ");
  if (!/<img\b/i.test(all)) out.push("No images found — consider adding visuals (see Suggest images).");
  for (const s of l.steps) {
    const words = stripHtml(s.html ?? "").split(/\s+/).filter(Boolean).length;
    if (words > 600) out.push(`"${s.title}" is ${words} words long — split it into shorter topics for readability.`);
    const long = stripHtml(s.html ?? "").split("\n").find((p) => p.split(/\s+/).length > 120);
    if (long) out.push(`"${s.title}" contains a paragraph over 120 words — break it up with bullets or sub-headings.`);
  }
  return out.length ? out : ["Content structure looks complete. Consider adding a video to reinforce the main concept."];
}

/* ------------------------------ LLM (optional) ------------------------------ */
export async function llm(system: string, user: string): Promise<string | null> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  try {
    const res = await fetch(process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.AI_MODEL ?? "gpt-4o-mini",
        temperature: 0.2,
        messages: [{ role: "system", content: system }, { role: "user", content: user }],
      }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json.choices?.[0]?.message?.content ?? null;
  } catch {
    return null;
  }
}

export type Passage = { title: string; text: string };

/** Learner assistant restricted to supplied course content. */
export async function answerFromContent(question: string, corpus: Passage[]) {
  const q = new Set(tokens(question).filter((w) => !STOP.has(w)));
  const scored = corpus
    .flatMap((p) => sentences(p.text).concat(p.text.split("\n").filter((l) => l.length > 30 && l.length < 300)).map((s) => ({ s, title: p.title })))
    .map((x) => ({ ...x, score: tokens(x.s).filter((w) => q.has(w)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const top = scored.filter((x) => (seen.has(x.s) ? false : (seen.add(x.s), true))).slice(0, 4);
  if (!top.length || top[0].score < Math.min(2, q.size)) {
    return { grounded: false, sources: [] as string[], answer: "I can only answer questions about your course content, and I couldn't find anything relevant to that question. Try rephrasing it using terms from your lessons." };
  }
  const sources = [...new Set(top.map((t) => t.title))];
  const context = top.map((t) => `[${t.title}] ${t.s}`).join("\n");
  const ai = await llm(
    "You are the Inspire London College learning assistant. Answer ONLY using the course excerpts provided. If they do not contain the answer say so. Be concise and encouraging.",
    `Excerpts:\n${context}\n\nQuestion: ${question}`,
  );
  return {
    grounded: true,
    sources,
    answer: ai ?? `Here is what your course material says:\n\n${top.map((t) => `• ${t.s}`).join("\n")}`,
  };
}

export async function explainConcept(concept: string, corpus: Passage[]) {
  return answerFromContent(`Explain ${concept} in simple terms`, corpus);
}
