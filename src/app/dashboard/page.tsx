import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader, FramedCard } from "@/components/ui/framed";
import { Button } from "@/components/ui/button";
import { getDashboardStats, getRecentDecks, getProfile } from "@/lib/queries/user";
import { formatDate, pluralize } from "@/lib/utils";
import Link from "next/link";
import { Layers, Sparkles, ArrowRight, LayoutDashboard } from "lucide-react";

export default async function DashboardPage() {
  const [stats, recentDecks, profile] = await Promise.all([
    getDashboardStats(),
    getRecentDecks(),
    getProfile(),
  ]);

  return (
    <DashboardShell currentPath="/dashboard" profile={profile}>
      <div className="w-full space-y-8 px-1 sm:px-2">
        <PageHeader
          icon={<LayoutDashboard className="h-7 w-7 sm:h-8 sm:w-8 text-primary" />}
          title="Dashboard"
          subtitle="Welcome back! Here's your study overview."
        />

        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <FramedCard>
            <CardHeader className="pb-4">
              <CardDescription className="flex items-center gap-2 font-display uppercase tracking-wider text-[10px] font-semibold">
                <Layers className="h-4 w-4 text-primary" /> Total Decks
              </CardDescription>
              <CardTitle className="text-3xl font-display font-extrabold">{stats?.totalDecks ?? 0}</CardTitle>
            </CardHeader>
          </FramedCard>
          <FramedCard>
            <CardHeader className="pb-4">
              <CardDescription className="flex items-center gap-2 font-display uppercase tracking-wider text-[10px] font-semibold">
                <Sparkles className="h-4 w-4 text-primary" /> Total Flashcards
              </CardDescription>
              <CardTitle className="text-3xl font-display font-extrabold">{stats?.totalFlashcards ?? 0}</CardTitle>
            </CardHeader>
          </FramedCard>
        </div>

        <div className="flex flex-col sm:flex-row gap-4">
          <Button asChild size="lg">
            <Link href="/decks">
              <Layers className="mr-2 h-4 w-4" />
              View All Decks
            </Link>
          </Button>
          <Button variant="outline" size="lg" asChild>
            <Link href="/">Study Decks</Link>
          </Button>
        </div>

        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold font-display tracking-tight">Recent Decks</h2>
            <Button variant="ghost" size="sm" asChild>
              <Link href="/decks">
                View all <ArrowRight className="ml-1 h-4 w-4" />
              </Link>
            </Button>
          </div>
          {recentDecks.length === 0 ? (
            <FramedCard corners="all">
              <CardContent className="py-12 text-center">
                <Sparkles className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                <p className="text-muted-foreground mb-4">No decks yet. Create your first deck to start studying!</p>
                <Button asChild>
                  <Link href={profile ? "/decks" : "/login"}>{profile ? "View All Decks" : "Sign In to Get Started"}</Link>
                </Button>
              </CardContent>
            </FramedCard>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {recentDecks.map((deck) => {
                const count = deck.flashcard_count ?? 0;
                return (
                  <Link key={deck.id} href={`/decks/${deck.id}`} className="block">
                    <FramedCard interactive className="h-full">
                      <CardHeader>
                        <CardTitle className="line-clamp-1 font-display">{deck.name}</CardTitle>
                        <CardDescription>
                          {count} {pluralize(count, "card")} · Updated {formatDate(deck.updated_at)}
                        </CardDescription>
                      </CardHeader>
                    </FramedCard>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </DashboardShell>
  );
}
