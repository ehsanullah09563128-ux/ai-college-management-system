"use client";

import { useRef, useState } from "react";

type Msg = { role: "user" | "ai"; text: string; sources?: string[] };

const SUGGESTIONS = ["What are the four functions of management?", "Explain market segmentation", "What is the difference between profit and cash flow?"];

export function AiChat() {
  const [msgs, setMsgs] = useState<Msg[]>([{ role: "ai", text: "Hi! I'm your AI tutor. I answer questions using only your unlocked course content. What would you like to understand?" }]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const send = async (text: string) => {
    if (!text.trim() || busy) return;
    setMsgs((m) => [...m, { role: "user", text }]);
    setQ("");
    setBusy(true);
    try {
      const r = await fetch("/api/ai/assistant", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question: text }) });
      const j = await r.json();
      setMsgs((m) => [...m, { role: "ai", text: j.answer ?? j.error ?? "Sorry, something went wrong.", sources: j.sources }]);
    } finally {
      setBusy(false);
      setTimeout(() => end.current?.scrollIntoView({ behavior: "smooth" }), 50);
    }
  };

  return (
    <div className="flex h-[70vh] flex-col rounded-xl border border-line bg-card">
      <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
        {msgs.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : "flex"}>
            <div className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm ${m.role === "user" ? "bg-brand text-brand-fg" : "bg-soft"}`}>
              {m.text}
              {!!m.sources?.length && <p className="mt-2 text-xs opacity-70">Sources: {m.sources.join(", ")}</p>}
            </div>
          </div>
        ))}
        {busy && <p className="text-sm text-muted">Thinking…</p>}
        <div ref={end} />
      </div>
      <div className="border-t border-line p-3">
        <div className="mb-2 flex flex-wrap gap-2">{SUGGESTIONS.map((s) => <button key={s} onClick={() => void send(s)} className="rounded-full border border-line px-3 py-1 text-xs hover:bg-soft">{s}</button>)}</div>
        <form onSubmit={(e) => { e.preventDefault(); void send(q); }} className="flex gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Ask a question" placeholder="Ask about your course content…" className="h-11 flex-1 rounded-lg border border-line bg-card px-3 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30" />
          <button disabled={busy} className="h-11 rounded-lg bg-brand px-5 text-sm font-medium text-brand-fg disabled:opacity-50">Send</button>
        </form>
      </div>
    </div>
  );
}
