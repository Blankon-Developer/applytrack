import { listApplications } from "@/ui/data";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "@/ui/navigation";
import {
  ArrowRight,
  BarChart3,
  Bell,
  BriefcaseBusiness,
  LayoutDashboard,
  Lightbulb,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Sun,
  X,
} from "lucide-react";
import { useTheme } from "@/ui/components/theme/theme-provider";
import { StatusBadge } from "@/ui/components/ui/status-badge";
import type { ApplicationStatus } from "@/applications/status";

type SearchApp = {
  id: string;
  jobTitle: string;
  companyName: string;
  platform: string;
  status: ApplicationStatus;
};

const SHORTCUTS = [
  { label: "Go to Overview", href: "/", icon: LayoutDashboard },
  { label: "Go to Applications", href: "/applications", icon: BriefcaseBusiness },
  { label: "Go to Analytics", href: "/analytics", icon: BarChart3 },
  { label: "Go to Insights", href: "/insights", icon: Lightbulb },
  { label: "Go to Reminders", href: "/reminders", icon: Bell },
  { label: "Go to Sync Hub", href: "/sync", icon: RefreshCw },
  { label: "Add new application", href: "/applications/new", icon: Plus },
];

function ApplicationResults({
  loading,
  results,
  onPick,
}: {
  loading: boolean;
  results: SearchApp[];
  onPick: (app: SearchApp) => void;
}) {
  return (
    <div className="mb-2">
      <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
        {loading ? "Searching…" : `Applications (${results.length})`}
      </p>
      {!loading && results.length === 0 ? (
        <p className="px-2.5 py-3 text-xs text-slate-500 dark:text-zinc-400">No matching applications found.</p>
      ) : (
        <div className="space-y-0.5">
          {results.map((app) => (
            <button
              key={app.id}
              type="button"
              onClick={() => onPick(app)}
              className="flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left transition hover:bg-slate-100 dark:hover:bg-white/5"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-[#1C1C1C] dark:text-zinc-100">{app.jobTitle}</p>
                <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                  {app.companyName} · {app.platform}
                </p>
              </div>
              <StatusBadge status={app.status} className="shrink-0" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Page shortcuts matching the query, plus the theme switch. */
function QuickActions({
  query,
  onNavigate,
  onClose,
}: {
  query: string;
  onNavigate: (href: string) => void;
  onClose: () => void;
}) {
  const { theme, toggleTheme } = useTheme();
  const needle = query.trim().toLowerCase();
  const shortcuts = needle ? SHORTCUTS.filter((s) => s.label.toLowerCase().includes(needle)) : SHORTCUTS;
  return (
    <div>
      <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-zinc-500">
        Quick Actions
      </p>
      <div className="space-y-0.5">
        {shortcuts.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.href}
              type="button"
              onClick={() => onNavigate(item.href)}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-white/5"
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 text-slate-400 dark:text-zinc-500" />
                {item.label}
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-slate-300 dark:text-zinc-600" />
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => {
            toggleTheme();
            onClose();
          }}
          className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-sm text-slate-700 transition hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-white/5"
        >
          <span className="flex items-center gap-2.5">
            {theme === "dark" ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4 text-slate-400" />
            )}
            Switch to {theme === "dark" ? "Light" : "Dark"} mode
          </span>
          <span className="text-[11px] text-slate-400 dark:text-zinc-500">Theme</span>
        </button>
      </div>
    </div>
  );
}

export function QuickSearchModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchApp[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setResults([]);
      return;
    }
    const timer = setTimeout(() => inputRef.current?.focus(), 20);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const { items } = await listApplications({ q: trimmed, take: 6 });
        if (active) setResults(items);
      } catch {
        if (active) setResults([]);
      } finally {
        if (active) setLoading(false);
      }
    }, 180);

    return () => {
      clearTimeout(timer);
      active = false;
    };
  }, [query, open]);

  if (!open) return null;

  const navigate = (href: string) => {
    onClose();
    router.push(href);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 pt-[12vh] backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quick search"
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#16171C]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-slate-100 px-4 py-3 dark:border-white/10">
          <Search className="h-4 w-4 shrink-0 text-slate-400 dark:text-zinc-500" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              if (e.key === "Enter" && results[0]) {
                navigate(`/applications/${results[0].id}`);
              }
            }}
            placeholder="Search applications by title or company, or jump to a page…"
            className="w-full bg-transparent text-sm text-[#1C1C1C] outline-none placeholder:text-slate-400 dark:text-white dark:placeholder:text-zinc-500"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:text-zinc-500 dark:hover:bg-white/5 dark:hover:text-zinc-300"
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2">
          {query.trim() && (
            <ApplicationResults
              loading={loading}
              results={results}
              onPick={(app) => navigate(`/applications/${app.id}`)}
            />
          )}

          <QuickActions query={query} onNavigate={navigate} onClose={onClose} />
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-[11px] text-slate-400 dark:border-white/10 dark:bg-white/[0.02] dark:text-zinc-500">
          <span>Type to search jobs &amp; companies</span>
          <span>ESC to close</span>
        </div>
      </div>
    </div>
  );
}
