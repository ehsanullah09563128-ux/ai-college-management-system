/**
 * Small shadcn-style design system (server-compatible primitives).
 */
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

export function btnCls(variant: "primary" | "secondary" | "ghost" | "danger" = "primary", size: "sm" | "md" = "md") {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none cursor-pointer whitespace-nowrap",
    size === "sm" ? "h-8 px-3 text-sm" : "h-10 px-4 text-sm",
    variant === "primary" && "bg-brand text-brand-fg hover:opacity-90",
    variant === "secondary" && "border border-line bg-card hover:bg-soft",
    variant === "ghost" && "hover:bg-soft",
    variant === "danger" && "bg-red-600 text-white hover:bg-red-700",
  );
}

export function LinkButton({ href, variant, size, className, ...p }: ComponentProps<typeof Link> & { variant?: Parameters<typeof btnCls>[0]; size?: "sm" | "md" }) {
  return <Link href={href} className={cn(btnCls(variant, size), className)} {...p} />;
}

export function Card({ className, ...p }: ComponentProps<"section">) {
  return <section className={cn("rounded-xl border border-line bg-card p-5 shadow-sm", className)} {...p} />;
}

export function CardTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="text-base font-semibold">{children}</h2>
      {action}
    </div>
  );
}

const TONES = {
  gray: "bg-slate-500/15 text-slate-700 dark:text-slate-300",
  green: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  amber: "bg-amber-500/20 text-amber-800 dark:text-amber-300",
  red: "bg-red-500/15 text-red-700 dark:text-red-300",
  blue: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  violet: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
};
export type Tone = keyof typeof TONES;
export function Badge({ tone = "gray", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium", TONES[tone], className)}>{children}</span>;
}

/** Maps common status strings to a badge tone. */
export function StatusBadge({ status }: { status: string }) {
  const t: Tone =
    /pass|complete|active|publish|issued|paid|verified|approved|merit|distinction|enrolled|registered|sent|graded/.test(status) ? "green"
    : /refer|pending|review|due|applied|invited|submitted|draft|contacted|interested|requested|awarding|queued/.test(status) ? "amber"
    : /fail|reject|overdue|lost|disabled|flagged|expired/.test(status) ? "red"
    : /new/.test(status) ? "blue" : "gray";
  return <Badge tone={t}>{status.replace(/_/g, " ")}</Badge>;
}

export const inputCls =
  "h-10 w-full rounded-lg border border-line bg-card px-3 text-sm placeholder:text-muted/70 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30";

export function Input(p: ComponentProps<"input">) {
  return <input {...p} className={cn(inputCls, p.className)} />;
}
export function Select(p: ComponentProps<"select">) {
  return <select {...p} className={cn(inputCls, p.className)} />;
}
export function Textarea(p: ComponentProps<"textarea">) {
  return <textarea {...p} className={cn(inputCls, "h-auto min-h-24 py-2", p.className)} />;
}

export function Field({ label, children, hint, className }: { label: string; children: ReactNode; hint?: string; className?: string }) {
  return (
    <label className={cn("flex flex-col gap-1.5 text-sm", className)}>
      <span className="font-medium">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: string; tone?: Tone }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <p className={cn("mt-1 text-2xl font-semibold", tone === "red" && "text-red-600", tone === "green" && "text-emerald-600")}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </Card>
  );
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-soft", className)} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-brand transition-all duration-700" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-line p-6 text-center text-sm text-muted">{children}</div>;
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
            {head.map((h) => (
              <th key={h} scope="col" className="px-3 py-2 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="[&_td]:px-3 [&_td]:py-2.5 [&_tr]:border-b [&_tr]:border-line/60 [&_tr:last-child]:border-0">{children}</tbody>
      </table>
    </div>
  );
}

export type SP = Promise<Record<string, string | string[] | undefined>>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
export const spStr = (sp: Record<string, string | string[] | undefined>, k: string) => first(sp[k]);

/** Flash message driven by ?ok= / ?error= (set by server actions via flash()). */
export function Flash({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const ok = first(sp.ok);
  const err = first(sp.error);
  if (!ok && !err) return null;
  return (
    <div role={err ? "alert" : "status"} className={cn("mb-4 rounded-lg border px-4 py-2.5 text-sm", err ? "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300" : "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300")}>
      {err ?? ok}
    </div>
  );
}

export function Details({ summary, children, open }: { summary: ReactNode; children: ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group rounded-lg border border-line bg-card">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
        {summary}
        <span aria-hidden className="text-muted transition-transform group-open:rotate-90">›</span>
      </summary>
      <div className="border-t border-line p-4">{children}</div>
    </details>
  );
}
