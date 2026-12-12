import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { applyAutoStatusRule, generateFollowUpReminders, listApplications, listReminders } from "@/ui/data";
import type { RailActivity, RailReminder } from "@/ui/components/layout/right-rail";

const SIDEBAR_STORAGE_KEY = "applytrack-sidebar-collapsed";

/** Sidebar collapse state, remembered in localStorage between visits. */
export function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1") setCollapsed(true);
    } catch {
      /* storage can be unavailable; keep the default */
    }
  }, []);

  function toggle() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  return [collapsed, toggle] as const;
}

/** Cmd+K / Ctrl+K toggles quick search anywhere in the dashboard. */
export function useQuickSearchShortcut(setOpen: Dispatch<SetStateAction<boolean>>) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [setOpen]);
}

/**
 * Pending reminders and recent activity for the right rail. Reloaded on every
 * navigation and vault change; the follow-up and auto-status rules run first so
 * the rail shows their results.
 */
export function useRailData(pathname: string, dataRevision?: number) {
  const [reminders, setReminders] = useState<RailReminder[]>([]);
  const [activities, setActivities] = useState<RailActivity[]>([]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await generateFollowUpReminders();
        await applyAutoStatusRule();
        const [items, { items: recent }] = await Promise.all([listReminders(), listApplications({ take: 5 })]);
        if (!active) return;
        setReminders(items.filter((item) => item.status === "PENDING"));
        setActivities(recent);
      } catch {
        // The dashboard handles locking and refreshes once the vault opens.
      }
    })();
    return () => {
      active = false;
    };
  }, [pathname, dataRevision]);

  return { reminders, activities };
}
