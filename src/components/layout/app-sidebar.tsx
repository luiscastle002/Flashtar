"use client";

import Link from "next/link";
import { FlashtarLogo } from "@/components/shared/flashtar-logo";
import { cn } from "@/lib/utils";
import { useSidebar } from "./sidebar-provider";
import { SidebarContent } from "./sidebar-content";
import { SidebarToggle } from "./sidebar-toggle";
import type { Profile } from "@/types";

interface AppSidebarProps {
  profile?: Profile | null;
  dueCount?: number | null;
}

export function AppSidebar({
  profile,
  dueCount,
}: AppSidebarProps) {
  const { isCollapsed } = useSidebar();

  return (
    <aside
      className={cn(
        "hidden md:flex flex-col border-r bg-card/85 backdrop-blur-sm transition-all duration-300 ease-in-out shrink-0 select-none",
        isCollapsed ? "w-16" : "w-64",
      )}
    >
      {/* Sidebar Header (Logo) */}
      <div
        className={cn(
          "h-16 flex items-center border-b px-6 transition-all duration-300",
          isCollapsed ? "justify-center px-0" : "justify-start",
        )}
      >
        <Link
          href="/info"
          title="About Flashtar"
          className="flex items-center gap-2 font-display uppercase tracking-widest font-semibold select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md"
        >
          <FlashtarLogo className="h-7 w-7 shrink-0" />
          {!isCollapsed && (
            <span className="animate-in fade-in duration-300">Flashtar</span>
          )}
        </Link>
      </div>

      {/* Navigation Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-1 scrollbar-thin">
        <SidebarContent
          profile={profile}
          dueCount={dueCount}
        />
      </div>

      {/* Sidebar Footer (Toggle) */}
      <div
        className={cn(
          "p-3 border-t flex transition-all duration-300",
          isCollapsed ? "justify-center" : "justify-between items-center",
        )}
      >
        {!isCollapsed && (
          <span className="text-[10px] text-muted-foreground/60 select-none animate-in fade-in duration-300">
            Flashtar v1.3
          </span>
        )}
        <SidebarToggle className="h-8 w-8" />
      </div>
    </aside>
  );
}
