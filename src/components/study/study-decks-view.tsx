import { BookOpen } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { getCurrentUser, getProfile } from "@/lib/queries/user";
import { getStudyDecks, getDeckDueCounts } from "@/actions/study-decks";
import { StudyDeckCard } from "@/components/study/study-deck-card";
import { CreateStudyDeckButton } from "@/components/study/create-study-deck-button";
import { EmptyStudyState } from "@/components/study/empty-study-state";
import { AddStudyDeckCard } from "@/components/study/add-study-deck-card";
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
        <div className="flex items-center justify-between gap-4 pb-6 border-b border-zinc-200 dark:border-zinc-800">
          <div className="flex items-center gap-4 min-w-0">
            {/* Corner-bracketed Open Book Icon */}
            <div className="relative flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 shrink-0">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 w-3.5 h-3.5 border-t-2 border-l-2 border-zinc-400 dark:border-zinc-500 rounded-tl-sm"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 right-0 w-3.5 h-3.5 border-t-2 border-r-2 border-zinc-400 dark:border-zinc-500 rounded-tr-sm"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-0 left-0 w-3.5 h-3.5 border-b-2 border-l-2 border-zinc-400 dark:border-zinc-500 rounded-bl-sm"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-0 right-0 w-3.5 h-3.5 border-b-2 border-r-2 border-zinc-400 dark:border-zinc-500 rounded-br-sm"
              />
              <BookOpen className="h-7 w-7 sm:h-8 sm:w-8 text-primary" />
            </div>

            <div className="min-w-0">
              <h1 className="text-3xl sm:text-4xl font-semibold font-display tracking-tight truncate">
                Study Decks
              </h1>
              <p className="text-xs text-muted-foreground mt-1 font-display uppercase tracking-wider font-semibold">
                {totalDue > 0
                  ? `${totalDue} ${pluralize(totalDue, "card")} due for review today`
                  : "You're all caught up for today 🎉"}
              </p>
            </div>
          </div>

          {!isEmpty && (
            <CreateStudyDeckButton
              trigger={
                <button
                  type="button"
                  aria-label="New Deck"
                  className="group relative flex flex-col items-center justify-center w-16 h-16 sm:w-[72px] sm:h-[72px] shrink-0 border border-dashed border-zinc-400/75 dark:border-zinc-700/80 bg-card/50 dark:bg-zinc-950/40 hover:border-zinc-900 dark:hover:border-zinc-300 hover:bg-zinc-900/5 dark:hover:bg-white/[0.04] transition-all duration-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-px -left-px w-2.5 h-2.5 border-t-2 border-l-2 border-zinc-500 dark:border-zinc-400 group-hover:border-zinc-950 dark:group-hover:border-white transition-colors"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -top-px -right-px w-2.5 h-2.5 border-t-2 border-r-2 border-zinc-500 dark:border-zinc-400 group-hover:border-zinc-950 dark:group-hover:border-white transition-colors"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-px -left-px w-2.5 h-2.5 border-b-2 border-l-2 border-zinc-500 dark:border-zinc-400 group-hover:border-zinc-950 dark:group-hover:border-white transition-colors"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-px -right-px w-2.5 h-2.5 border-b-2 border-r-2 border-zinc-500 dark:border-zinc-400 group-hover:border-zinc-950 dark:group-hover:border-white transition-colors"
                  />
                  <span className="font-display text-xs sm:text-[13px] font-semibold leading-tight text-foreground group-hover:text-zinc-950 dark:group-hover:text-white">
                    New
                  </span>
                  <span className="font-display text-xs sm:text-[13px] font-semibold leading-tight text-foreground group-hover:text-zinc-950 dark:group-hover:text-white">
                    Deck
                  </span>
                </button>
              }
            />
          )}
        </div>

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
