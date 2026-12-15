import type { ReactNode } from "react";
import { Search } from "lucide-react";
import { logout } from "@/actions/auth";
import { NotificationBell, Sidebar, ThemeToggle } from "@/components/shell";
import { requireUser } from "@/lib/auth";
import { navFor, ROLE_LABEL } from "@/lib/rbac";
import { initials } from "@/lib/utils";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireUser();
  const items = navFor(user.role);
  return (
    <div className="min-h-screen lg:pl-64">
      <Sidebar items={items}>
        <div className="border-t border-line p-3">
          <div className="flex items-center gap-3 rounded-lg p-2">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand/15 text-sm font-semibold text-brand">{initials(user.name)}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{user.name}</p>
              <p className="truncate text-xs text-muted">{ROLE_LABEL[user.role]}</p>
            </div>
          </div>
          <form action={logout}>
            <button className="mt-1 w-full rounded-lg px-3 py-2 text-left text-sm text-muted hover:bg-soft">Sign out</button>
          </form>
        </div>
      </Sidebar>
      <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-bg/85 px-4 pl-16 backdrop-blur lg:pl-6">
        <form action="/search" role="search" className="relative max-w-md flex-1">
          <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
          <input
            name="q"
            type="search"
            aria-label="Global search"
            placeholder="Search learners, units, assignments, documents…"
            className="h-10 w-full rounded-lg border border-line bg-card pl-9 pr-3 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
          />
        </form>
        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <NotificationBell />
        </div>
      </header>
      <main id="main" className="mx-auto max-w-7xl px-4 py-6 lg:px-6">
        {children}
      </main>
    </div>
  );
}
