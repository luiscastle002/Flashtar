import { redirect } from "next/navigation";
import { BookOpen } from "lucide-react";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { Card, CardContent } from "@/components/ui/card";
import { getCurrentUser, getProfile } from "@/lib/queries/user";
import { getStudyDecks, getDeckDueCounts } from "@/actions/study-decks";
import { StudyDeckCard } from "@/components/study/study-deck-card";
import { CreateStudyDeckButton } from "@/components/study/create-study-deck-button";
import { getTranslations } from "next-intl/server";

export async function generateMetadata() {
  const t = await getTranslations("study");
  return {
    title: `${t("title")} — Flashtar`,
    description: t("no_decks_desc"),
  };
}

export default async function StudyPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const [profile, decks, t] = await Promise.all([
    getProfile(),
    getStudyDecks(),
    getTranslations("study"),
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

  return (
    <DashboardShell currentPath="/study" profile={profile}>
      <div className="space-y-8 max-w-5xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-semibold font-display tracking-tight flex items-center gap-3">
              <BookOpen className="h-7 w-7 text-primary" />
              {t("title")}
            </h1>
            <p className="text-xs text-muted-foreground mt-1 font-display uppercase tracking-wider font-semibold">
              {totalDue > 0
                ? t("due_count_plural", { count: totalDue })
                : t("all_caught_up")}
            </p>
          </div>
          <CreateStudyDeckButton
            className="shrink-0"
          />
        </div>

        {/* Decks grid */}
        {decksWithDue.length === 0 ? (
          <EmptyState t={t} />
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

function EmptyState({
  t,
}: {
  t: (key: string) => string;
}) {
  return (
    <Card>
      <CardContent className="py-16 text-center">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-primary/10 mb-5">
          <BookOpen className="h-8 w-8 text-primary" />
        </div>
        <h2 className="text-xl font-semibold font-display tracking-tight mb-2">{t("no_decks_title")}</h2>
        <p className="text-muted-foreground mb-6 max-w-sm mx-auto">
          {t("no_decks_desc")}
        </p>
        <CreateStudyDeckButton />
      </CardContent>
    </Card>
  );
}
