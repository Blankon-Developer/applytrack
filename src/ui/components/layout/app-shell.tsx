import { usePathname } from "@/ui/navigation";
import { useEffect, useState } from "react";
import { MobileSidebarDrawer, Sidebar } from "@/ui/components/layout/sidebar";
import { QuickSearchModal } from "@/ui/components/layout/quick-search";
import { TopBar } from "@/ui/components/layout/top-bar";
import { RightRailBody, RightRailSlideOver } from "@/ui/components/layout/right-rail";
import { useQuickSearchShortcut, useRailData, useSidebarCollapsed } from "@/ui/components/layout/app-shell-hooks";

export function AppShell({ children, dataRevision }: { children: React.ReactNode; dataRevision?: number }) {
  const pathname = usePathname();

  const [sidebarCollapsed, toggleSidebar] = useSidebarCollapsed();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [rightRailOpen, setRightRailOpen] = useState(pathname === "/");
  const { reminders, activities } = useRailData(pathname, dataRevision);
  useQuickSearchShortcut(setSearchOpen);

  // The rail starts open on the overview and closed on every other page.
  useEffect(() => {
    setRightRailOpen(pathname === "/");
  }, [pathname]);

  return (
    <div className="flex min-h-screen">
      <Sidebar collapsed={sidebarCollapsed} pendingReminders={reminders.length} />

      <MobileSidebarDrawer
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
        pendingReminders={reminders.length}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          pathname={pathname}
          railOpen={rightRailOpen}
          hasReminders={reminders.length > 0}
          onOpenMenu={() => setMobileMenuOpen(true)}
          onToggleSidebar={toggleSidebar}
          onOpenSearch={() => setSearchOpen(true)}
          onToggleRail={() => setRightRailOpen((v) => !v)}
        />

        <div className="flex min-w-0 flex-1">
          <main className="min-w-0 flex-1 overflow-x-hidden">
            <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">{children}</div>
          </main>

          {/* Desktop Adaptive Right Rail */}
          {rightRailOpen && (
            <aside className="sticky top-14 hidden h-[calc(100vh-3.5rem)] w-72 shrink-0 overflow-y-auto border-l border-slate-200/80 bg-white px-4 py-5 xl:block dark:border-white/10 dark:bg-[#111216]">
              <RightRailBody reminders={reminders} activities={activities} />
            </aside>
          )}
        </div>
      </div>

      {rightRailOpen && (
        <RightRailSlideOver reminders={reminders} activities={activities} onClose={() => setRightRailOpen(false)} />
      )}

      <QuickSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
