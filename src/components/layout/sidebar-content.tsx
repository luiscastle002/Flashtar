"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Shield } from "lucide-react";
import { cn } from "@/lib/utils";
import { navigationItems } from "@/config/navigation";
import { useSidebar } from "./sidebar-provider";
import { Tooltip, TooltipTrigger, TooltipContent } from "@/components/ui/tooltip";
import type { Profile } from "@/types";

interface SidebarContentProps {
  profile?: Profile | null;
  dueCount?: number | null;
  forceExpanded?: boolean;
  onItemClick?: () => void;
}

export function SidebarContent({
  profile,
  dueCount,
  forceExpanded = false,
  onItemClick,
}: SidebarContentProps) {
  const pathname = usePathname();
  const { isCollapsed } = useSidebar();

  const showCollapsed = isCollapsed && !forceExpanded;

  const renderLink = (
    href: string,
    label: string,
    icon: React.ComponentType<{ className?: string }>,
    key: string
  ) => {
    // Study matches both "/" and "/study/*"
    const isActive =
      href === "/"
        ? pathname === "/" || pathname === "/study" || pathname.startsWith("/study/")
        : pathname === href || pathname.startsWith(`${href}/`);
    const Icon = icon;

    const badgeCount = key === "study" ? dueCount : null;
    const hasBadge = typeof badgeCount === "number" && badgeCount > 0;

    const linkEl = (
      <Link
        href={href}
        onClick={onItemClick}
        className={cn(
          "flex items-center rounded-lg px-3 py-2 text-sm transition-colors w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          isActive
            ? "bg-zinc-900/10 text-zinc-950 border border-zinc-400/40 dark:bg-zinc-800/70 dark:text-zinc-100 dark:border-zinc-500/40 font-medium"
            : "text-muted-foreground border border-transparent hover:bg-accent hover:text-accent-foreground"
        )}
      >
        <div className={cn("flex items-center w-full", showCollapsed ? "justify-center" : "gap-3")}>
          <Icon className="h-4 w-4 shrink-0" />
          {!showCollapsed && (
            <span className="truncate font-display text-sm font-medium">
              {label}
            </span>
          )}
        </div>
        
        {hasBadge && !showCollapsed && (
          <span className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white shrink-0">
            {badgeCount}
          </span>
        )}
        {hasBadge && showCollapsed && (
          <span className="absolute top-1.5 right-1.5 flex h-2 w-2 rounded-full bg-red-500" />
        )}
      </Link>
    );

    if (showCollapsed) {
      return (
        <Tooltip key={href} delayDuration={0}>
          <TooltipTrigger asChild>
            <div className="relative w-full">{linkEl}</div>
          </TooltipTrigger>
          <TooltipContent side="right" className="flex items-center gap-2">
            {label}
            {hasBadge && (
              <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500/20 text-red-300 px-1 text-[9px] font-bold">
                {badgeCount}
              </span>
            )}
          </TooltipContent>
        </Tooltip>
      );
    }

    return <div key={href} className="w-full">{linkEl}</div>;
  };

  return (
    <div className="space-y-1 w-full">
      {navigationItems.map((item) =>
        renderLink(item.href, item.label, item.icon, item.key)
      )}
      
      {profile?.is_admin && (
        <>
          {renderLink("/admin", "Admin", Shield, "admin")}
        </>
      )}
    </div>
  );
}
