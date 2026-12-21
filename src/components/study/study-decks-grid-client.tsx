"use client";

import { useEffect, useState } from "react";
import { BookOpen } from "lucide-react";
import { StudyDeckCard } from "@/components/study/study-deck-card";
import { CreateStudyDeckButton } from "@/components/study/create-study-deck-button";
import { EmptyStudyState } from "@/components/study/empty-study-state";
import { AddStudyDeckCard } from "@/components/study/add-study-deck-card";
import { OfflineSlotBanner } from "@/components/study/offline-slot-banner";
import { PageHeader, FramedActionButton } from "@/components/ui/framed";
import { pluralize } from "@/lib/utils";
import type { StudyDeck } from "@/types";
import type { LocalCompanionClientConfig, OfflineSlotNotice } from "@/lib/storage/types";
import {
  fetchLocalCompanionDeckCards,
  isCardDueNow,
} from "@/lib/storage/providers/local-companion";
import { COMPANION_CARDS_CHANGED_EVENT } from "@/lib/storage/import-cards-client";

export type StudyDeckWithDue = StudyDeck & { due_count: number; new_count: number };

interface StudyDecksGridClientProps {
  initialDecks: StudyDeckWithDue[];
  companionConfigs: LocalCompanionClientConfig[];
  serverOfflineNotices: OfflineSlotNotice[];
  isGuest: boolean;
}

export function StudyDecksGridClient({
  initialDecks,
  companionConfigs,
  serverOfflineNotices,
  isGuest,
}: StudyDecksGridClientProps) {
  const [decks, setDecks] = useState<StudyDeckWithDue[]>(initialDecks);
  const [offlineNotices, setOfflineNotices] = useState<OfflineSlotNotice[]>(serverOfflineNotices);

  useEffect(() => {
    setDecks(initialDecks);
  }, [initialDecks]);

  // Merge Local Companion Server due & total counts directly in the browser
  useEffect(() => {
    if (isGuest || companionConfigs.length === 0 || initialDecks.length === 0) return;

    let cancelled = false;

    async function loadCompanionCounts() {
      const extraDueByDeck: Record<string, number> = {};
      const extraTotalByDeck: Record<string, number> = {};
      const clientOffline: OfflineSlotNotice[] = [];
      const nowMs = Date.now();

      for (const cfg of companionConfigs) {
        let slotOffline = false;
        let slotReason: string | undefined;

        await Promise.all(
          initialDecks.map(async (deck) => {
            const res = await fetchLocalCompanionDeckCards(cfg, deck.id);
            if (res.offline) {
              slotOffline = true;
              slotReason = res.error;
              return;
            }
            extraTotalByDeck[deck.id] = (extraTotalByDeck[deck.id] ?? 0) + res.cards.length;
            const dueCount = res.cards.filter((c) => isCardDueNow(c, nowMs)).length;
            extraDueByDeck[deck.id] = (extraDueByDeck[deck.id] ?? 0) + dueCount;
          })
        );

        if (slotOffline) {
          clientOffline.push({
            slotId: cfg.slotId,
            label: cfg.label || "Local DB",
            provider: "local-companion",
            reason: slotReason,
          });
        }
      }

      if (cancelled) return;

      setOfflineNotices([...serverOfflineNotices, ...clientOffline]);
      setDecks(
        initialDecks.map((d) => ({
          ...d,
          due_count: (d.due_count ?? 0) + (extraDueByDeck[d.id] ?? 0),
          card_count: (d.card_count ?? 0) + (extraTotalByDeck[d.id] ?? 0),
        }))
      );
    }

    loadCompanionCounts();

    const handleChanged = () => {
      loadCompanionCounts();
    };
    window.addEventListener(COMPANION_CARDS_CHANGED_EVENT, handleChanged);

    return () => {
      cancelled = true;
      window.removeEventListener(COMPANION_CARDS_CHANGED_EVENT, handleChanged);
    };
  }, [initialDecks, companionConfigs, serverOfflineNotices, isGuest]);

  const totalDue = decks.reduce((sum, d) => sum + (d.due_count ?? 0), 0);
  const isEmpty = decks.length === 0;

  return (
    <div className="w-full space-y-6 px-1 sm:px-2">
      {/* Header & Divider */}
      <PageHeader
        icon={<BookOpen className="h-7 w-7 sm:h-8 sm:w-8 text-primary" />}
        title="Study Decks"
        subtitle={
          totalDue > 0
            ? `${totalDue} ${pluralize(totalDue, "card")} due for review today`
            : "You're all caught up for today 🎉"
        }
        action={
          !isEmpty ? (
            <CreateStudyDeckButton
              trigger={
                <FramedActionButton
                  line1="New"
                  line2="Deck"
                  aria-label="New Deck"
                />
              }
            />
          ) : undefined
        }
      />

      {offlineNotices.length > 0 && <OfflineSlotBanner notices={offlineNotices} />}

      {/* Decks grid or empty state */}
      {isEmpty ? (
        <EmptyStudyState isGuest={isGuest} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {decks.map((deck) => (
            <StudyDeckCard key={deck.id} deck={deck} isGuest={isGuest} />
          ))}
          <AddStudyDeckCard isGuest={isGuest} />
        </div>
      )}
    </div>
  );
}
