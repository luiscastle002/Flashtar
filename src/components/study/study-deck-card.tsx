"use client";

import type { CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Play } from "lucide-react";
import Image from "next/image";
import type { StudyDeck } from "@/types";
import { getDeckIconUrl } from "@/lib/utils/image";
import { CountryFlag } from "@/components/shared/country-flag";

interface StudyDeckCardProps {
  deck: StudyDeck & { due_count?: number; new_count?: number };
  isGuest?: boolean;
}

export function StudyDeckCard({ deck, isGuest = false }: StudyDeckCardProps) {
  const router = useRouter();
  const hasDue = (deck.due_count ?? 0) > 0;
  const customIconUrl = getDeckIconUrl(deck.custom_icon_path);
  const deckColor = deck.color?.trim() || "#d4d4d8";

  const handlePlayClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (isGuest) {
      router.push("/login");
      return;
    }
    router.push(deck.card_count > 0 ? `/study/${deck.id}/session` : `/study/${deck.id}`);
  };

  return (
    <Link
      href={isGuest ? "/login" : `/study/${deck.id}`}
      data-has-due={hasDue ? "true" : "false"}
      style={{ "--deck-color": deckColor } as CSSProperties}
      className="study-deck-card group relative flex items-center min-h-[124px] sm:min-h-[132px] border border-dashed border-zinc-400/75 dark:border-zinc-700/80 bg-card/75 dark:bg-zinc-950/55 backdrop-blur-sm transition-all duration-300 overflow-hidden select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {/* Solid L-shaped corner accents: top-right & bottom-left */}
      <span
        aria-hidden="true"
        className="study-deck-corner pointer-events-none absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-zinc-500/80 dark:border-zinc-400/80 transition-colors duration-300 z-20"
      />
      <span
        aria-hidden="true"
        className="study-deck-corner pointer-events-none absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 border-zinc-500/80 dark:border-zinc-400/80 transition-colors duration-300 z-20"
      />

      {/* Top-Left Corner Triangle: Due Count or Check */}
      <div
        aria-label={hasDue ? `${deck.due_count} cards due` : "All caught up"}
        className="pointer-events-none absolute top-0 left-0 w-12 h-12 z-10"
      >
        <svg viewBox="0 0 48 48" className="w-full h-full">
          <polygon
            points="0,0 48,0 0,48"
            className="study-deck-triangle-fill transition-colors duration-300"
          />
          <line
            x1="0"
            y1="48"
            x2="48"
            y2="0"
            strokeWidth="1.5"
            className="study-deck-triangle-line transition-colors duration-300"
          />
        </svg>
        <span className="study-deck-accent-text absolute top-1.5 left-2 font-display text-xs font-bold leading-none text-muted-foreground transition-colors duration-300">
          {hasDue ? (
            deck.due_count
          ) : (
            <Check className="h-3.5 w-3.5" />
          )}
        </span>
      </div>

      {/* Center Content: Circular Deck Icon + Title & Card Count */}
      <div className="flex items-center gap-3.5 min-w-0 w-full pl-9 pr-14 py-5">
        {deck.icon_type === "image" && customIconUrl ? (
          <span className="relative inline-block w-12 h-12 rounded-full overflow-hidden border border-zinc-300 dark:border-zinc-700/80 shrink-0 bg-muted">
            <Image src={customIconUrl} alt={deck.name} fill className="object-cover" />
          </span>
        ) : (
          <span className="inline-flex items-center justify-center w-12 h-12 rounded-full border border-zinc-300 dark:border-zinc-700/80 bg-muted/60 shrink-0">
            <CountryFlag
              value={deck.emoji ?? "📚"}
              className="text-2xl h-6 w-8 rounded-sm"
              alt="Deck icon"
            />
          </span>
        )}

        <div className="min-w-0 flex-1">
          <p className="font-display text-lg font-semibold leading-tight truncate text-foreground">
            {deck.name}
          </p>
          <p className="text-[11px] text-muted-foreground mt-1 font-display uppercase tracking-wider font-semibold">
            {`${deck.card_count} ${deck.card_count === 1 ? "CARD" : "CARDS"}`}
          </p>
        </div>
      </div>

      {/* Bottom-Right Corner Triangle Action Button */}
      <button
        type="button"
        onClick={handlePlayClick}
        aria-label={
          hasDue
            ? `Study ${deck.name} (${deck.due_count} due)`
            : deck.card_count > 0
              ? `Study ${deck.name}`
              : `Browse ${deck.name}`
        }
        title={hasDue ? `Study (${deck.due_count})` : "Browse"}
        className="group/play absolute bottom-0 right-0 w-14 h-14 z-20 cursor-pointer focus-visible:outline-none"
        style={{ clipPath: "polygon(100% 0, 100% 100%, 0 100%)" }}
      >
        <svg viewBox="0 0 56 56" className="w-full h-full">
          <polygon
            points="56,0 56,56 0,56"
            className="study-deck-triangle-fill transition-colors duration-300"
          />
          <line
            x1="0"
            y1="56"
            x2="56"
            y2="0"
            strokeWidth="1.5"
            className="study-deck-triangle-line transition-colors duration-300"
          />
        </svg>
        <Play className="study-deck-accent-text absolute bottom-2.5 right-2.5 h-3.5 w-3.5 text-muted-foreground transition-all duration-200 group-hover/play:scale-110" />
      </button>
    </Link>
  );
}
