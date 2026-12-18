import { redirect, notFound } from "next/navigation";
import Image from "next/image";
import { getCurrentUser, getProfile } from "@/lib/queries/user";
import { getStudyDeckWithSettings } from "@/actions/study-decks";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { DeckSettingsForm } from "@/components/study/deck-settings-form";
import { PageHeader } from "@/components/ui/framed";
import type { DeckStudySettings } from "@/types";
import { getDeckIconUrl } from "@/lib/utils/image";
import { CountryFlag } from "@/components/shared/country-flag";


interface SettingsPageProps {
  params: Promise<{ deckId: string }>;
}

export const metadata = {
  title: "Deck Settings — Flashtar",
};

export default async function DeckSettingsPage({ params }: SettingsPageProps) {
  const { deckId } = await params;
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [profile, deckData] = await Promise.all([
    getProfile(),
    getStudyDeckWithSettings(deckId),
  ]);

  if (!deckData) notFound();

  const deck = deckData as typeof deckData & {
    name: string;
    description: string | null;
    emoji: string | null;
    color: string;
    icon_type: "emoji" | "image";
    custom_icon_path: string | null;
    is_archived: boolean;
    deck_study_settings: DeckStudySettings | null;
  };

  const customIconUrl = getDeckIconUrl(deck.custom_icon_path);

  return (
    <DashboardShell currentPath="/study" profile={profile}>
      <div className="w-full space-y-6 px-1 sm:px-2">
        <PageHeader
          icon={
            deck.icon_type === "image" && customIconUrl ? (
              <span className="relative inline-block w-10 h-10 rounded-full overflow-hidden border">
                <Image src={customIconUrl} alt={deck.name} fill className="object-cover" />
              </span>
            ) : (
              <CountryFlag value={deck.emoji ?? "📚"} className="text-3xl h-7 w-9 rounded-sm" alt="Deck icon" />
            )
          }
          title="Deck Settings"
          subtitle={deck.name}
        />
        <div className="max-w-2xl">
          <DeckSettingsForm
            deckId={deckId}
            settings={deck.deck_study_settings}
            isArchived={deck.is_archived}
            deckName={deck.name}
            deckDescription={deck.description}
            deckEmoji={deck.emoji}
            deckColor={deck.color}
            iconType={deck.icon_type}
            customIconPath={deck.custom_icon_path}
          />
        </div>
      </div>
    </DashboardShell>
  );
}
