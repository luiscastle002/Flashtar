import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Play, Settings } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getCurrentUser, getProfile } from "@/lib/queries/user";
import { getStudyDeckWithSettings, getDeckDueCounts } from "@/actions/study-decks";
import { getStudyCards } from "@/actions/imports";
import { ImportToStudyDeckButton } from "@/components/study/import-to-study-deck-button";
import { ImportCsvButton } from "@/components/study/import-csv-button";
import { ImportApkgButton } from "@/components/study/import-apkg-button";
import { StudyCardListManager } from "@/components/study/study-card-list-manager";
import { ToggleCardVisibilityButton } from "@/components/study/toggle-card-visibility-button";
import { ToggleAutoAudioButton } from "@/components/study/toggle-auto-audio-button";
import { RelativeTimeFormatter } from "@/components/study/relative-time-formatter";
import type { DeckStudySettings, StudyCard } from "@/types";
import { getDeckIconUrl } from "@/lib/utils/image";
import { formatDate, pluralize } from "@/lib/utils";
import { CountryFlag } from "@/components/shared/country-flag";
import { FramedCard } from "@/components/ui/framed";
import {
  getUserCompanionClientConfigs,
  loadPersonalSupabaseDeckCards,
} from "@/lib/storage/merged-loader";
import { isCardDueNow } from "@/lib/storage/providers/local-companion";


interface StudyDeckPageProps {
  params: Promise<{ deckId: string }>;
  searchParams: Promise<{
    search?: string;
    page?: string;
    sort?: "name_asc" | "name_desc" | "created_asc" | "created_desc";
    suspended?: "all" | "suspended_only";
    cursor?: string;
    direction?: "next" | "prev";
  }>;
}

export async function generateMetadata({ params }: StudyDeckPageProps) {
  const { deckId } = await params;
  const deckData = await getStudyDeckWithSettings(deckId);
  return {
    title: `${deckData?.name ?? "Study Decks"} — Flashtar`,
  };
}

export default async function StudyDeckPage({ params, searchParams }: StudyDeckPageProps) {
  const { deckId } = await params;
  const sParams = await searchParams;
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [profile, deckData, dueCounts, personalRes, companionConfigs] = await Promise.all([
    getProfile(),
    getStudyDeckWithSettings(deckId),
    getDeckDueCounts(deckId),
    loadPersonalSupabaseDeckCards(user.id, deckId),
    getUserCompanionClientConfigs(user.id),
  ]);

  if (!deckData) notFound();

  // Parse parameters from searchParams Promise
  const page = sParams.page ? Number(sParams.page) : 1;
  const search = sParams.search;
  const sort = sParams.sort;
  const suspended = sParams.suspended;
  const cursor = sParams.cursor;
  const direction = sParams.direction;

  const deck = deckData as typeof deckData & {
    name: string;
    description: string | null;
    emoji: string | null;
    icon_type: "emoji" | "image";
    custom_icon_path: string | null;
    deck_study_settings: DeckStudySettings | null;
  };

  const showCardPreview = deck.deck_study_settings?.show_card_preview ?? true;
  const autoplayAudioFront = deck.deck_study_settings?.autoplay_audio_front ?? true;
  const autoplayAudioBack = deck.deck_study_settings?.autoplay_audio_back ?? true;

  let cards: StudyCard[] = [];
  let totalCards = deck.card_count;
  let useKeyset = false;
  let nextCursor: string | null = null;
  let prevCursor: string | null = null;

  // Database Query Optimization: Skip card loading entirely if visibility is disabled
  if (showCardPreview) {
    const cardData = await getStudyCards(deckId, {
      search,
      page,
      sort,
      suspended,
      cursor,
      direction,
      limit: 100, // Display only 100 cards per page
    });
    const mainTagged: StudyCard[] = cardData.cards.map((c) => ({
      ...c,
      sourceSlotId: "default-supabase" as const,
    }));
    const filteredPersonal = search?.trim()
      ? personalRes.cards.filter(
          (c) =>
            c.front.toLowerCase().includes(search.toLowerCase()) ||
            c.back.toLowerCase().includes(search.toLowerCase()) ||
            (c.sentence ?? "").toLowerCase().includes(search.toLowerCase())
        )
      : personalRes.cards;
    cards = page === 1 ? [...mainTagged, ...filteredPersonal] : mainTagged;
    totalCards = cardData.count + personalRes.cards.length;
    useKeyset = cardData.useKeyset;
    nextCursor = cardData.nextCursor;
    prevCursor = cardData.prevCursor;
  }

  const personalDue = personalRes.cards.filter((c) => isCardDueNow(c)).length;
  const totalDue = (dueCounts?.total_due ?? 0) + personalDue;
  const newCount = dueCounts?.new_count ?? 0;
  const learnCount = dueCounts?.learn_count ?? 0;
  const reviewCount = dueCounts?.review_count ?? 0;
  const canStartSession = totalDue > 0 || companionConfigs.length > 0;

  const customIconUrl = getDeckIconUrl(deck.custom_icon_path);

  const formattedCreationDate = formatDate(deck.created_at);

  return (
    <DashboardShell currentPath="/study" profile={profile}>
      <div className="w-full space-y-6 px-1 sm:px-2">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 flex-wrap pb-6 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-start gap-4 flex-1 min-w-0">
            <div className="relative flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 shrink-0">
              <span aria-hidden="true" className="pointer-events-none absolute top-0 left-0 w-3.5 h-3.5 border-t-2 border-l-2 border-zinc-400 dark:border-zinc-500 rounded-tl-sm" />
              <span aria-hidden="true" className="pointer-events-none absolute top-0 right-0 w-3.5 h-3.5 border-t-2 border-r-2 border-zinc-400 dark:border-zinc-500 rounded-tr-sm" />
              <span aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 w-3.5 h-3.5 border-b-2 border-l-2 border-zinc-400 dark:border-zinc-500 rounded-bl-sm" />
              <span aria-hidden="true" className="pointer-events-none absolute bottom-0 right-0 w-3.5 h-3.5 border-b-2 border-r-2 border-zinc-400 dark:border-zinc-500 rounded-br-sm" />
              {deck.icon_type === "image" && customIconUrl ? (
                <span className="relative inline-block w-10 h-10 rounded-full overflow-hidden border bg-muted shrink-0">
                  <Image src={customIconUrl} alt={deck.name} fill className="object-cover" />
                </span>
              ) : (
                <CountryFlag value={deck.emoji ?? "📚"} className="text-3xl h-7 w-9 rounded-sm" alt="Deck icon" />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-2xl sm:text-3xl font-semibold font-display tracking-tight truncate">{deck.name}</h1>
              {deck.description && (
                <p className="text-muted-foreground text-sm mt-0.5">{deck.description}</p>
              )}
              <div className="flex flex-col gap-1 mt-3">
                <div className="flex items-center gap-3 flex-wrap">
                  <Badge variant="outline">{totalCards} total {pluralize(totalCards, "card")}</Badge>
                  {newCount > 0 && <Badge className="bg-zinc-900 text-white border-transparent dark:bg-white dark:text-zinc-950 font-semibold">{newCount} new</Badge>}
                  {learnCount > 0 && <Badge className="bg-red-600/90 text-white border-transparent dark:bg-red-500/85 dark:text-white">{learnCount} learning</Badge>}
                  {reviewCount > 0 && <Badge className="bg-zinc-200 text-zinc-800 border-zinc-300 dark:bg-zinc-800 dark:text-zinc-200 dark:border-zinc-700">{reviewCount} review</Badge>}
                </div>
                <div className="text-xs text-muted-foreground flex items-center gap-2 mt-2 flex-wrap">
                  <span>Created {formattedCreationDate}</span>
                  <span>•</span>
                  {deck.last_studied_at ? (
                    <RelativeTimeFormatter date={deck.last_studied_at} />
                  ) : (
                    <span>Never studied</span>
                  )}
                </div>
              </div>
            </div>
          </div>
          <div className="flex gap-2 items-center">
            <ToggleCardVisibilityButton deckId={deckId} currentVisible={showCardPreview} />
            <ToggleAutoAudioButton
              deckId={deckId}
              autoplayAudioFront={autoplayAudioFront}
              autoplayAudioBack={autoplayAudioBack}
            />
            <Button variant="outline" size="sm" asChild>
              <Link href={`/study/${deckId}/settings`}>
                <Settings className="h-4 w-4" />
              </Link>
            </Button>
            <Button
              size="sm"
              disabled={!canStartSession}
              asChild={canStartSession}
            >
              {canStartSession ? (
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
          </div>
        </div>

        {/* Add cards CTA */}
        <div className="flex gap-2 flex-wrap">
          <ImportToStudyDeckButton deckId={deckId} />
          <ImportCsvButton deckId={deckId} />
          <ImportApkgButton deckId={deckId} />
        </div>

        {/* Cards list */}
        <div className="space-y-2">
          <h2 className="font-semibold">Cards</h2>
          {showCardPreview ? (
            <StudyCardListManager
              initialCards={cards}
              totalCount={totalCards}
              useKeyset={useKeyset}
              nextCursor={nextCursor}
              prevCursor={prevCursor}
              deckId={deckId}
              companionConfigs={companionConfigs}
              serverOfflineNotices={personalRes.offlineNotices}
            />
          ) : (
            <FramedCard corners="all" className="flex flex-col items-center justify-center p-12 text-center space-y-4">
              <div className="text-3xl">🔒</div>
              <div className="space-y-1">
                <h3 className="font-semibold text-lg font-display">🔒 Cards are hidden</h3>
                <p className="text-sm text-muted-foreground max-w-xs">Study this deck to reveal its content.</p>
              </div>
              <div className="pt-2">
                <ToggleCardVisibilityButton deckId={deckId} currentVisible={showCardPreview} />
              </div>
            </FramedCard>
          )}
        </div>
      </div>
    </DashboardShell>
  );
}
