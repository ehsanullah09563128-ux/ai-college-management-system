import Link from "next/link";
import { Lock, CheckCircle2, PlayCircle } from "lucide-react";
import { Badge, Card, CardTitle, EmptyState, Flash, LinkButton, PageHeader, ProgressBar, StatusBadge, type SP } from "@/components/ui";
import { requireLearner } from "@/lib/auth";
import { getLearnerOverview } from "@/lib/progress";
import { fmtDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata = { title: "My Learning" };

export default async function LearnPage({ searchParams }: { searchParams: SP }) {
  const user = await requireLearner();
  const sp = await searchParams;
  const ov = await getLearnerOverview(user.id);
  if (!ov) return <><PageHeader title="My Learning" /><EmptyState>You are not enrolled yet. Please contact Admissions.</EmptyState></>;
  return (
    <>
      <PageHeader title={ov.qualification.title} description={`${ov.qualification.level ?? ""} · ${ov.units.length} units`} actions={ov.next && <LinkButton href={ov.next.href}>Continue: {ov.next.label}</LinkButton>} />
      <Flash sp={sp} />
      <Card className="mb-6">
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm"><span className="font-medium">Overall progress</span><span>{ov.percent}%{ov.etaDate && <span className="text-muted"> · est. completion {fmtDate(ov.etaDate)}</span>}</span></div>
        <ProgressBar value={ov.percent} className="mt-2" />
      </Card>
      <ol className="space-y-4">
        {ov.units.map((u) => (
          <li key={u.unit.id}>
            <Card className={u.locked ? "opacity-80" : ""}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex gap-3">
                  <span className="mt-0.5 text-brand">{u.locked ? <Lock size={20} className="text-muted" /> : u.complete ? <CheckCircle2 size={20} className="text-emerald-600" /> : <PlayCircle size={20} />}</span>
                  <div>
                    <h2 className="font-semibold">{u.unit.code}: {u.unit.title}</h2>
                    <p className="text-sm text-muted">{u.unit.description}</p>
                    {u.locked && <p className="mt-2 rounded-lg bg-amber-500/10 p-2 text-sm text-amber-800 dark:text-amber-300">🔒 {u.lockReason}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {u.assignment && <StatusBadge status={u.assignmentStatus} />}
                  {!u.locked && <LinkButton href={`/learn/unit/${u.unit.id}`} variant="secondary" size="sm">Open unit</LinkButton>}
                </div>
              </div>
              {!u.locked && (
                <div className="mt-4">
                  <ProgressBar value={u.percent} />
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                    <span>{u.lessonsDone}/{u.lessonsTotal} lectures</span>
                    {u.dueAt && <span>Assignment due {fmtDate(u.dueAt)}</span>}
                  </div>
                </div>
              )}
              <div className="mt-3 flex flex-wrap gap-1.5">
                <span className="text-xs text-muted">To unlock next unit:</span>
                {u.checks.map((c) => <Badge key={c.key} tone={c.met ? "green" : "gray"}>{c.met ? "✓ " : ""}{c.label}</Badge>)}
              </div>
            </Card>
          </li>
        ))}
      </ol>
      {ov.completed && <Card className="mt-6"><CardTitle>🎉 Qualification complete</CardTitle><LinkButton href="/certificates">Apply for your certificate</LinkButton></Card>}
      <p className="mt-4 text-xs text-muted"><Link href="/assignments" className="underline">View all assignments</Link></p>
    </>
  );
}
