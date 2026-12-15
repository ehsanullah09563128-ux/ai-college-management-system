"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  Home, BookOpen, FileText, Award, Sparkles, Users, ClipboardList, GraduationCap, Layers, Wand2,
  CheckSquare, ShieldCheck, PoundSterling, BarChart3, CalendarDays, Megaphone, Bell, Mail, UserCog,
  KeyRound, ScrollText, Menu, X, Moon, Sun, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  home: Home, book: BookOpen, file: FileText, award: Award, sparkles: Sparkles, users: Users,
  clipboard: ClipboardList, graduation: GraduationCap, layers: Layers, wand: Wand2, check: CheckSquare,
  shield: ShieldCheck, pound: PoundSterling, chart: BarChart3, calendar: CalendarDays, megaphone: Megaphone,
  bell: Bell, mail: Mail, "user-cog": UserCog, key: KeyRound, scroll: ScrollText,
};

type Item = { href: string; label: string; icon: string; group: string };

export function Sidebar({ items, children }: { items: Item[]; children: ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const groups = [...new Set(items.map((i) => i.group))];
  return (
    <>
      <button
        className="fixed left-3 top-3 z-40 grid h-10 w-10 place-items-center rounded-lg border border-line bg-card lg:hidden"
        aria-label={open ? "Close navigation" : "Open navigation"}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? <X size={18} /> : <Menu size={18} />}
      </button>
      {open && <div className="fixed inset-0 z-30 bg-black/40 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 flex w-64 flex-col border-r border-line bg-card transition-transform lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex h-16 items-center gap-2 border-b border-line px-5 pl-16 lg:pl-5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand font-bold text-brand-fg">I</span>
          <div className="leading-tight">
            <p className="text-sm font-semibold">Inspire London</p>
            <p className="text-[11px] text-muted">College Platform</p>
          </div>
        </div>
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-4">
          {groups.map((g) => (
            <div key={g} className="mb-4">
              <p className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted">{g}</p>
              {items.filter((i) => i.group === g).map((i) => {
                const Icon = ICONS[i.icon] ?? Home;
                const active = path === i.href || (i.href !== "/dashboard" && path.startsWith(i.href));
                return (
                  <Link
                    key={i.href}
                    href={i.href}
                    aria-current={active ? "page" : undefined}
                    className={cn("flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors", active ? "bg-brand/10 font-medium text-brand" : "text-fg/80 hover:bg-soft")}
                  >
                    <Icon size={17} aria-hidden />
                    {i.label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        {children}
      </aside>
    </>
  );
}

export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  return (
    <button
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      className="grid h-9 w-9 place-items-center rounded-lg border border-line bg-card hover:bg-soft"
      onClick={() => {
        const next = !dark;
        setDark(next);
        document.documentElement.classList.toggle("dark", next);
        localStorage.setItem("theme", next ? "dark" : "light");
      }}
    >
      {dark ? <Sun size={16} /> : <Moon size={16} />}
    </button>
  );
}

type Notif = { id: number; title: string; body: string | null; href: string | null; read: boolean; createdAt: string };

export function NotificationBell() {
  const [data, setData] = useState<{ unread: number; items: Notif[] }>({ unread: 0, items: [] });
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const es = new EventSource("/api/notifications/stream");
    es.onmessage = (e) => setData(JSON.parse(e.data));
    return () => es.close();
  }, []);
  return (
    <div className="relative">
      <button
        aria-label={`Notifications, ${data.unread} unread`}
        aria-expanded={open}
        className="relative grid h-9 w-9 place-items-center rounded-lg border border-line bg-card hover:bg-soft"
        onClick={() => setOpen(!open)}
      >
        <Bell size={16} />
        {data.unread > 0 && (
          <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">{data.unread > 9 ? "9+" : data.unread}</span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-2 w-80 max-w-[85vw] rounded-xl border border-line bg-card p-2 shadow-xl" role="menu">
          <p className="px-2 py-1 text-xs font-semibold uppercase tracking-wide text-muted">Latest notifications</p>
          {data.items.length === 0 && <p className="p-3 text-sm text-muted">You&apos;re all caught up.</p>}
          {data.items.map((n) => (
            <Link key={n.id} href={n.href ?? "/notifications"} onClick={() => setOpen(false)} className="block rounded-lg p-2 text-sm hover:bg-soft">
              <span className={cn("block", !n.read && "font-semibold")}>{n.title}</span>
              {n.body && <span className="line-clamp-2 text-xs text-muted">{n.body}</span>}
            </Link>
          ))}
          <Link href="/notifications" onClick={() => setOpen(false)} className="mt-1 block rounded-lg p-2 text-center text-sm font-medium text-brand hover:bg-soft">
            View all
          </Link>
        </div>
      )}
    </div>
  );
}
