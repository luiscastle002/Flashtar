import { redirect, notFound } from "next/navigation";
import { getCurrentUser, getProfile } from "@/lib/queries/user";
import { getStudyDeckWithSettings } from "@/actions/study-decks";
import { getSessionQueue, startStudySession } from "@/actions/study-sessions";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { StudySessionClient } from "@/components/study/session/study-session-client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { BookOpen } from "lucide-react";
import Link from "next/link";
import type { DeckStudySettings, StudyCard } from "@/types";
import {
  getUserCompanionClientConfigs,
  loadPersonalSupabaseDeckCards,
} from "@/lib/storage/merged-loader";
import { isCardDueNow } from "@/lib/storage/providers/local-companion";

interface SessionPageProps {
  params: Promise<{ deckId: string }>;
}

export const metadata = {
  title: "Self Study — Flashtar",
};

export default async function StudySessionPage({ params }: SessionPageProps) {
  const { deckId } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [profile, deckData, queueRes, personalRes, companionConfigs] = await Promise.all([
    getProfile(),
    getStudyDeckWithSettings(deckId),
    getSessionQueue(deckId),
    loadPersonalSupabaseDeckCards(user.id, deckId),
    getUserCompanionClientConfigs(user.id),
  ]);

  if (!deckData) notFound();

  const mainCards: StudyCard[] = (queueRes.cards ?? []).map((c) => ({
    ...c,
    sourceSlotId: "default-supabase" as const,
  }));

  const personalDueCards = personalRes.cards.filter((c) => isCardDueNow(c));
  const mergedServerCards = [...mainCards, ...personalDueCards];

  // Only short-circuit to "All caught up!" if there are NO server due cards AND NO connected local companion slots
  if (mergedServerCards.length === 0 && companionConfigs.length === 0) {
    return (
      <DashboardShell currentPath="/study" profile={profile}>
        <div className="flex items-center justify-center min-h-[60vh]">
          <Card className="max-w-sm w-full">
            <CardContent className="py-12 text-center space-y-4">
              <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-primary/10">
                <BookOpen className="h-7 w-7 text-primary" />
              </div>
              <div>
                <p className="font-semibold text-lg">All caught up!</p>
                <p className="text-sm text-muted-foreground mt-1">
                  No cards are due in {deckData.name} right now.
                </p>
              </div>
              <Button asChild variant="outline">
                <Link href={`/study/${deckId}`}>Back to Deck</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </DashboardShell>
    );
  }

  // Create the session record before rendering
  const sessionResult = await startStudySession(deckId);
  if ("error" in sessionResult || !sessionResult.data) {
    return (
      <DashboardShell currentPath="/study" profile={profile}>
        <p className="text-destructive">
          Failed to start session: {sessionResult.error ?? "Unknown error"}
        </p>
      </DashboardShell>
    );
  }

  const deck = deckData as typeof deckData & { deck_study_settings: DeckStudySettings | null };
  const showConfidenceBar = deck.deck_study_settings?.show_confidence_bar ?? true;
  const autoplayAudioFront = deck.deck_study_settings?.autoplay_audio_front ?? true;
  const autoplayAudioBack = deck.deck_study_settings?.autoplay_audio_back ?? true;

  return (
    <DashboardShell currentPath="/study" profile={profile}>
      <StudySessionClient
        initialCards={mergedServerCards}
        sessionId={sessionResult.data.id}
        deckId={deckId}
        deckName={deck.name}
        deckSettings={deck.deck_study_settings}
        showConfidenceBar={showConfidenceBar}
        autoplayAudioFront={autoplayAudioFront}
        autoplayAudioBack={autoplayAudioBack}
        companionConfigs={companionConfigs}
        serverOfflineNotices={personalRes.offlineNotices}
      />
    </DashboardShell>
  );
}
