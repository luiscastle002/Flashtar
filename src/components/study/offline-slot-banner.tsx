"use client";

import { WifiOff } from "lucide-react";
import type { OfflineSlotNotice } from "@/lib/storage/types";

interface OfflineSlotBannerProps {
  notices: OfflineSlotNotice[];
  className?: string;
}

export function OfflineSlotBanner({ notices, className = "" }: OfflineSlotBannerProps) {
  if (!notices || notices.length === 0) return null;

  const uniqueLabels = Array.from(new Set(notices.map((n) => n.label || "External DB")));
  const labelText =
    uniqueLabels.length === 1
      ? `${uniqueLabels[0]} offline — showing available cards`
      : `${uniqueLabels.join(", ")} offline — showing available cards`;

  return (
    <div
      role="status"
      className={`inline-flex items-center gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-300 ${className}`}
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-400" />
      <span>{labelText}</span>
    </div>
  );
}
