import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { getCurrentUser, getProfile } from "@/lib/queries/user";
import { getStudyDecks, getDeckDueCounts } from "@/actions/study-decks";
import {
  StudyDecksGridClient,
  type StudyDeckWithDue,
} from "@/components/study/study-decks-grid-client";
import {
  getUserCompanionClientConfigs,
  loadPersonalSupabaseDueCountsByDeck,
} from "@/lib/storage/merged-loader";
import type { LocalCompanionClientConfig, OfflineSlotNotice } from "@/lib/storage/types";

interface StudyDecksViewProps {
  currentPath: string;
}

export async function StudyDecksView({ currentPath }: StudyDecksViewProps) {
  const user = await getCurrentUser();

  let profile = null;
  let decksWithDue: StudyDeckWithDue[] = [];
  let companionConfigs: LocalCompanionClientConfig[] = [];
  let serverOfflineNotices: OfflineSlotNotice[] = [];

  if (user) {
    const [fetchedProfile, decks, companions] = await Promise.all([
      getProfile(),
      getStudyDecks(),
      getUserCompanionClientConfigs(user.id),
    ]);
    profile = fetchedProfile;
    companionConfigs = companions;

    const deckIds = decks.map((d) => d.id);
    const [dueCounts, personalCounts] = await Promise.all([
      Promise.all(decks.map((deck) => getDeckDueCounts(deck.id))),
      loadPersonalSupabaseDueCountsByDeck(user.id, deckIds),
    ]);

    serverOfflineNotices = personalCounts.offlineNotices;

    decksWithDue = decks.map((deck, i) => ({
      ...deck,
      card_count: (deck.card_count ?? 0) + (personalCounts.extraTotalByDeck[deck.id] ?? 0),
      due_count: (dueCounts[i]?.total_due ?? 0) + (personalCounts.extraDueByDeck[deck.id] ?? 0),
      new_count: dueCounts[i]?.new_count ?? 0,
    }));
  }

  return (
    <DashboardShell currentPath={currentPath} profile={profile}>
      <StudyDecksGridClient
        initialDecks={decksWithDue}
        companionConfigs={companionConfigs}
        serverOfflineNotices={serverOfflineNotices}
        isGuest={!user}
      />
    </DashboardShell>
  );
}
