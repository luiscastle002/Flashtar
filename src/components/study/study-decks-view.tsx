import { BookOpen } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { getCurrentUser, getProfile } from "@/lib/queries/user";
import { getStudyDecks, getDeckDueCounts } from "@/actions/study-decks";
import { StudyDeckCard } from "@/components/study/study-deck-card";
import { CreateStudyDeckButton } from "@/components/study/create-study-deck-button";
import { EmptyStudyState } from "@/components/study/empty-study-state";
import { AddStudyDeckCard } from "@/components/study/add-study-deck-card";
import { PageHeader, FramedActionButton } from "@/components/ui/framed";
import { pluralize } from "@/lib/utils";
import type { StudyDeck } from "@/types";

interface StudyDecksViewProps {
  currentPath: string;
}

export async function StudyDecksView({ currentPath }: StudyDecksViewProps) {
  const user = await getCurrentUser();

  let profile = null;
  let decksWithDue: Array<StudyDeck & { due_count: number; new_count: number }> = [];

  if (user) {
    const [fetchedProfile, decks] = await Promise.all([
      getProfile(),
      getStudyDecks(),
    ]);
    profile = fetchedProfile;

    const dueCounts = await Promise.all(
      decks.map((deck) => getDeckDueCounts(deck.id))
    );

    decksWithDue = decks.map((deck, i) => ({
      ...deck,
      due_count: dueCounts[i]?.total_due ?? 0,
      new_count: dueCounts[i]?.new_count ?? 0,
    }));
  }

  const totalDue = decksWithDue.reduce((sum, d) => sum + (d.due_count ?? 0), 0);
  const isEmpty = decksWithDue.length === 0;
  const isGuest = !user;

  return (
    <DashboardShell currentPath={currentPath} profile={profile}>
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

        {/* Decks grid or empty state */}
        {isEmpty ? (
          <EmptyStudyState isGuest={isGuest} />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {decksWithDue.map((deck) => (
              <StudyDeckCard key={deck.id} deck={deck} isGuest={isGuest} />
            ))}
            <AddStudyDeckCard isGuest={isGuest} />
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
