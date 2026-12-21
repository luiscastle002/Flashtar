"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Play } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { pluralize } from "@/lib/utils";
import type { LocalCompanionClientConfig } from "@/lib/storage/types";
import {
  fetchLocalCompanionDeckCards,
  isCardDueNow,
} from "@/lib/storage/providers/local-companion";
import { COMPANION_CARDS_CHANGED_EVENT } from "@/lib/storage/import-cards-client";

interface CompanionCounts {
  total: number;
  newCount: number;
  learnCount: number;
  reviewCount: number;
  totalDue: number;
}

function useCompanionDeckCounts(
  deckId: string,
  companionConfigs: LocalCompanionClientConfig[]
): CompanionCounts {
  const [counts, setCounts] = useState<CompanionCounts>({
    total: 0,
    newCount: 0,
    learnCount: 0,
    reviewCount: 0,
    totalDue: 0,
  });

  useEffect(() => {
    if (companionConfigs.length === 0) return;

    let cancelled = false;

    async function loadCounts() {
      let total = 0;
      let newCount = 0;
      let learnCount = 0;
      let reviewCount = 0;
      let totalDue = 0;
      const nowMs = Date.now();

      for (const cfg of companionConfigs) {
        const res = await fetchLocalCompanionDeckCards(cfg, deckId);
        if (res.offline) continue;

        total += res.cards.length;
        for (const card of res.cards) {
          if (card.state === "suspended" || card.state === "buried") continue;
          if (card.state === "new") {
            newCount += 1;
            totalDue += 1;
          } else if (card.state === "learn" && isCardDueNow(card, nowMs)) {
            learnCount += 1;
            totalDue += 1;
          } else if (
            (card.state === "review" || card.state === "leech") &&
            isCardDueNow(card, nowMs)
          ) {
            reviewCount += 1;
            totalDue += 1;
          }
        }
      }

      if (!cancelled) {
        setCounts({ total, newCount, learnCount, reviewCount, totalDue });
      }
    }

    loadCounts();

    const handleChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ deckId?: string }>).detail;
      if (!detail?.deckId || detail.deckId === deckId) {
        loadCounts();
      }
    };
    window.addEventListener(COMPANION_CARDS_CHANGED_EVENT, handleChanged);

    return () => {
      cancelled = true;
      window.removeEventListener(COMPANION_CARDS_CHANGED_EVENT, handleChanged);
    };
  }, [deckId, companionConfigs]);

  return counts;
}

interface StudyDeckHeaderBadgesProps {
  deckId: string;
  baseTotalCards: number;
  baseNewCount: number;
  baseLearnCount: number;
  baseReviewCount: number;
  companionConfigs: LocalCompanionClientConfig[];
}

export function StudyDeckHeaderBadges({
  deckId,
  baseTotalCards,
  baseNewCount,
  baseLearnCount,
  baseReviewCount,
  companionConfigs,
}: StudyDeckHeaderBadgesProps) {
  const extra = useCompanionDeckCounts(deckId, companionConfigs);

  const totalCards = baseTotalCards + extra.total;
  const newCount = baseNewCount + extra.newCount;
  const learnCount = baseLearnCount + extra.learnCount;
  const reviewCount = baseReviewCount + extra.reviewCount;

  return (
    <div className="flex items-center gap-3 flex-wrap">
      <Badge variant="outline">
        {totalCards} total {pluralize(totalCards, "card")}
      </Badge>
      {newCount > 0 && (
        <Badge className="bg-zinc-900 text-white border-transparent dark:bg-white dark:text-zinc-950 font-semibold">
          {newCount} new
        </Badge>
      )}
      {learnCount > 0 && (
        <Badge className="bg-red-600/90 text-white border-transparent dark:bg-red-500/85 dark:text-white">
          {learnCount} learning
        </Badge>
      )}
      {reviewCount > 0 && (
        <Badge className="bg-zinc-200 text-zinc-800 border-zinc-300 dark:bg-zinc-800 dark:text-zinc-200 dark:border-zinc-700">
          {reviewCount} review
        </Badge>
      )}
    </div>
  );
}

interface StudyDeckStartButtonProps {
  deckId: string;
  baseTotalDue: number;
  companionConfigs: LocalCompanionClientConfig[];
}

export function StudyDeckStartButton({
  deckId,
  baseTotalDue,
  companionConfigs,
}: StudyDeckStartButtonProps) {
  const extra = useCompanionDeckCounts(deckId, companionConfigs);
  const totalDue = baseTotalDue + extra.totalDue;
  const canStart = totalDue > 0 || companionConfigs.length > 0;

  return (
    <Button size="sm" disabled={!canStart} asChild={canStart}>
      {canStart ? (
        <Link href={`/study/${deckId}/session`}>
          <Play className="h-4 w-4 mr-1.5" />
          {totalDue > 0 ? `Study Now (${totalDue})` : "Study Now"}
        </Link>
      ) : (
        <>
          <Play className="h-4 w-4 mr-1.5" />
          Nothing due
        </>
      )}
    </Button>
  );
}
