import Link from "@/ui/navigation";
import { Bell, Menu, Moon, PanelLeft, PanelRight, Plus, Search, Sun } from "lucide-react";
import { useTheme } from "@/ui/components/theme/theme-provider";
import { Breadcrumb } from "@/ui/components/layout/breadcrumb";
import { cn } from "@/ui/utils";

/** Sticky header: menu and sidebar toggles, breadcrumb, then search, theme, rail and add buttons. */
export function TopBar({
  pathname,
  railOpen,
  hasReminders,
  onOpenMenu,
  onToggleSidebar,
  onOpenSearch,
  onToggleRail,
}: {
  pathname: string;
  railOpen: boolean;
  hasReminders: boolean;
  onOpenMenu: () => void;
  onToggleSidebar: () => void;
  onOpenSearch: () => void;
  onToggleRail: () => void;
}) {
  const { theme, toggleTheme } = useTheme();
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md lg:px-6 dark:border-white/10 dark:bg-[#111216]/90">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onOpenMenu}
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#1C1C1C] md:hidden dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-white"
          aria-label="Open navigation menu"
        >
          <Menu className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={onToggleSidebar}
          className="hidden rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-[#1C1C1C] md:inline-flex dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-white"
          aria-label="Toggle sidebar"
          title="Toggle sidebar"
        >
          <PanelLeft className="h-4 w-4" />
        </button>

        <Breadcrumb pathname={pathname} />
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2">
        <button
          type="button"
          onClick={onOpenSearch}
          className="flex items-center gap-2 rounded-xl border border-slate-200/90 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-500 transition hover:border-slate-300 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-400 dark:hover:border-white/20 dark:hover:bg-white/10"
          aria-label="Quick search"
        >
          <Search className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Search</span>
          <kbd className="hidden rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 ring-1 ring-slate-200/80 sm:inline dark:bg-[#16171C] dark:text-zinc-500 dark:ring-white/10">
            ⌘K
          </kbd>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-[#1C1C1C] dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-white"
          aria-label="Toggle color theme"
          title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        >
          {theme === "dark" ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={onToggleRail}
          className={cn(
            "relative rounded-xl p-2 transition",
            railOpen
              ? "bg-slate-100 text-[#1C1C1C] dark:bg-white/10 dark:text-white"
              : "text-slate-500 hover:bg-slate-100 hover:text-[#1C1C1C] dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-white",
          )}
          aria-label="Toggle notifications and activity panel"
          title="Notifications & activity"
        >
          <Bell className="h-4 w-4" />
          {hasReminders && (
            <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-[#111216]" />
          )}
        </button>

        <button
          type="button"
          onClick={onToggleRail}
          className="hidden rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-[#1C1C1C] xl:inline-flex dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-white"
          aria-label="Toggle right rail"
          title="Toggle right panel"
        >
          <PanelRight className="h-4 w-4" />
        </button>

        <Link href="/applications/new" className="btn-primary !px-3 !py-1.5 !text-xs">
          <Plus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Add Application</span>
          <span className="sm:hidden">Add</span>
        </Link>
      </div>
    </header>
  );
}
