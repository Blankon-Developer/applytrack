import Link from "@/ui/navigation";
import { ChevronRight } from "lucide-react";

const ROUTE_LABELS: Record<string, string> = {
  "/": "Overview",
  "/applications": "Applications",
  "/applications/new": "New Application",
  "/analytics": "Analytics",
  "/insights": "Insights",
  "/reminders": "Reminders",
  "/sync": "Sync Hub",
  "/settings": "Local settings",
};

export function getBreadcrumb(pathname: string): { label: string; sub?: string } {
  if (ROUTE_LABELS[pathname]) return { label: ROUTE_LABELS[pathname] };
  if (/^\/applications\/[^/]+\/edit$/.test(pathname)) {
    return { label: "Applications", sub: "Edit" };
  }
  if (/^\/applications\/[^/]+$/.test(pathname)) {
    return { label: "Applications", sub: "Detail" };
  }
  return { label: "Overview" };
}

export function Breadcrumb({ pathname }: { pathname: string }) {
  const breadcrumb = getBreadcrumb(pathname);
  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-xs">
      <Link
        href="/"
        className="hidden text-slate-400 hover:text-slate-700 sm:inline dark:text-zinc-500 dark:hover:text-zinc-300"
      >
        ApplyTrack
      </Link>
      <ChevronRight className="hidden h-3.5 w-3.5 text-slate-300 sm:inline dark:text-zinc-600" />
      <span className="truncate font-medium text-[#1C1C1C] dark:text-zinc-100">{breadcrumb.label}</span>
      {breadcrumb.sub && (
        <>
          <ChevronRight className="h-3.5 w-3.5 text-slate-300 dark:text-zinc-600" />
          <span className="truncate text-slate-500 dark:text-zinc-400">{breadcrumb.sub}</span>
        </>
      )}
    </nav>
  );
}
