import { LayoutDashboard, BookOpen, Layers, BarChart3, Settings, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  key: "dashboard" | "study" | "decks" | "statistics" | "settings";
  label: string;
  icon: LucideIcon;
  adminOnly?: boolean;
}

export const navigationItems: NavItem[] = [
  { href: "/dashboard", key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/study",     key: "study",     label: "Self Study", icon: BookOpen },
  { href: "/decks",     key: "decks",     label: "Decks", icon: Layers },
  { href: "/stats",     key: "statistics", label: "Statistics", icon: BarChart3 },
  { href: "/settings",  key: "settings",  label: "Settings", icon: Settings },
];
