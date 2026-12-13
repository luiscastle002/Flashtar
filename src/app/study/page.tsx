import { redirect } from "next/navigation";
import { BookOpen } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { getCurrentUser, getProfile } from "@/lib/queries/user";
import { getStudyDecks, getDeckDueCounts } from "@/actions/study-decks";
import { StudyDeckCard } from "@/components/study/study-deck-card";
import { CreateStudyDeckButton } from "@/components/study/create-study-deck-button";
import { EmptyStudyState } from "@/components/study/empty-study-state";
import { pluralize } from "@/lib/utils";

export const metadata = {
  title: "Study Decks — Flashtar",
  description:
    "Create a study deck or import flashcards to start studying with spaced repetition.",
};

export default async function StudyPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [profile, decks] = await Promise.all([
    getProfile(),
    getStudyDecks(),
  ]);

  // Fetch due counts for all decks in parallel
  const dueCounts = await Promise.all(
    decks.map((deck) => getDeckDueCounts(deck.id))
  );

  const decksWithDue = decks.map((deck, i) => ({
    ...deck,
    due_count: dueCounts[i]?.total_due ?? 0,
    new_count: dueCounts[i]?.new_count ?? 0,
  }));

  const totalDue = decksWithDue.reduce((sum, d) => sum + (d.due_count ?? 0), 0);

  const isEmpty = decksWithDue.length === 0;

  return (
    <DashboardShell currentPath="/study" profile={profile}>
      <div className={isEmpty ? "space-y-6 w-full" : "space-y-8 max-w-5xl"}>
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-semibold font-display tracking-tight flex items-center gap-3">
              <BookOpen className="h-7 w-7 text-primary" />
              Study Decks
            </h1>
            <p className="text-xs text-muted-foreground mt-1 font-display uppercase tracking-wider font-semibold">
              {totalDue > 0
                ? `${totalDue} ${pluralize(totalDue, "card")} due for review today`
                : "You're all caught up for today 🎉"}
            </p>
          </div>
          {!isEmpty && (
            <CreateStudyDeckButton
              className="shrink-0"
            />
          )}
        </div>

        {/* Decks grid */}
        {isEmpty ? (
          <EmptyStudyState />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {decksWithDue.map((deck) => (
              <StudyDeckCard key={deck.id} deck={deck} />
            ))}
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
