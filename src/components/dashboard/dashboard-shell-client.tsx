"use client";

import * as React from "react";
import Link from "next/link";
import { FlashtarLogo } from "@/components/shared/flashtar-logo";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { SpaceBackground } from "@/components/shared/space-background";
import { BlackHoleCompanion } from "@/components/shared/black-hole-companion";
import { SidebarProvider } from "@/components/layout/sidebar-provider";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { MobileSidebar } from "@/components/layout/mobile-sidebar";
import { UserMenu } from "@/components/layout/user-menu";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { usePathname, useRouter } from "next/navigation";
import type { Profile } from "@/types";

interface DashboardShellClientProps {
  children: React.ReactNode;
  currentPath: string;
  profile?: Profile | null;
  defaultCollapsed?: boolean;
}

export function DashboardShellClient({
  children,
  currentPath,
  profile,
  defaultCollapsed = false,
}: DashboardShellClientProps) {
  return (
    <SidebarProvider defaultCollapsed={defaultCollapsed}>
      <TooltipProvider>
        <DashboardShellInner
          profile={profile}
          currentPath={currentPath}
        >
          {children}
        </DashboardShellInner>
      </TooltipProvider>
    </SidebarProvider>
  );
}

function DashboardShellInner({
  children,
  profile,
}: {
  children: React.ReactNode;
  profile?: Profile | null;
  currentPath: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const isStudySession = /^\/study\/[^/]+\/session(\/|$)/.test(pathname ?? "");
  const [dueCount, setDueCount] = React.useState<number | null>(null);

  // Synchronize browser timezone to USER_TIMEZONE cookie
  React.useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const currentTzCookie = document.cookie
      .split("; ")
      .find((row) => row.startsWith("USER_TIMEZONE="))
      ?.split("=")[1];

    if (tz && currentTzCookie !== tz) {
      document.cookie = `USER_TIMEZONE=${tz}; path=/; max-age=31536000; SameSite=Lax`;
      router.refresh();
    }
  }, [router]);

  // Poll for spacing repetition study due counts
  React.useEffect(() => {
    if (!profile) return;

    async function fetchDueCount() {
      try {
        const res = await fetch("/api/study/due-count");
        if (res.ok) {
          const data = await res.json();
          setDueCount(data.selfStudyDue ?? 0);
        }
      } catch (err) {
        console.error("Error fetching due count:", err);
      }
    }

    fetchDueCount();
    const interval = setInterval(fetchDueCount, 2 * 60 * 1000); // Poll every 2 minutes
    return () => clearInterval(interval);
  }, [profile]);

  return (
    <div className="relative min-h-screen flex">
      <SpaceBackground />
      <div className="relative z-10 flex flex-1 min-w-0">
        
        {/* Collapsible Left Sidebar (Desktop) */}
        <AppSidebar profile={profile} dueCount={dueCount} />

        <div className="flex-1 flex flex-col min-w-0">
          <header className="relative h-16 border-b flex items-center justify-between px-4 md:px-6">
            
            {/* Hamburger Trigger for Mobile Drawer */}
            <MobileSidebar profile={profile} dueCount={dueCount} />
            
            <div className="md:hidden">
              <Link href="/info" title="About Flashtar" className="flex items-center gap-2 font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-md">
                <FlashtarLogo className="h-6 w-6" />
                Flashtar
              </Link>
            </div>

            {/* Optional dynamic centered header slot (used by Study Session top progress bar) */}
            <div
              id="flashtar-header-slot"
              className="flex-1 min-w-0 mx-2 flex items-center justify-center md:pointer-events-none md:absolute md:inset-y-0 md:left-1/2 md:-translate-x-1/2 md:w-full md:max-w-xl md:mx-0 md:px-4"
            />
            
            <div className="flex items-center gap-2 ml-auto shrink-0">
              <ThemeToggle />
              {profile ? (
                <UserMenu profile={profile} />
              ) : (
                <Button size="sm" asChild>
                  <Link href="/login">Sign In</Link>
                </Button>
              )}
            </div>
          </header>
          
          <main className="flex-1 p-4 md:p-6 overflow-auto">{children}</main>
        </div>
      </div>
      {!isStudySession && <BlackHoleCompanion />}
    </div>
  );
}
