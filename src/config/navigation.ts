import { LayoutDashboard, BookOpen, Layers, BarChart3, Settings, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  key: "study" | "decks" | "dashboard" | "statistics" | "settings";
  label: string;
  icon: LucideIcon;
  adminOnly?: boolean;
}

export const navigationItems: NavItem[] = [
  { href: "/",          key: "study",      label: "Study",     icon: BookOpen },
  { href: "/decks",     key: "decks",      label: "Decks",     icon: Layers },
  { href: "/dashboard", key: "dashboard",  label: "Dashboard", icon: LayoutDashboard },
  { href: "/stats",     key: "statistics", label: "Stats",     icon: BarChart3 },
  { href: "/settings",  key: "settings",   label: "Settings",  icon: Settings },
];
