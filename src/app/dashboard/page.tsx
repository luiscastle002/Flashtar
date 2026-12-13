import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { getDashboardStats, getRecentDecks, getProfile } from "@/lib/queries/user";
import { formatDate, pluralize } from "@/lib/utils";
import Link from "next/link";
import { Layers, Sparkles, ArrowRight } from "lucide-react";

export default async function DashboardPage() {
  const [stats, recentDecks, profile] = await Promise.all([
    getDashboardStats(),
    getRecentDecks(),
    getProfile(),
  ]);

  return (
    <DashboardShell currentPath="/dashboard" profile={profile}>
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold font-display tracking-tight">Dashboard</h1>
          <p className="text-muted-foreground">Welcome back! Here&apos;s your study overview.</p>
        </div>

        <div className="grid sm:grid-cols-2 gap-4">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-2 font-display uppercase tracking-wider text-[10px] font-semibold">
                <Layers className="h-4 w-4 text-primary" /> Total Decks
              </CardDescription>
              <CardTitle className="text-3xl font-display font-extrabold">{stats?.totalDecks ?? 0}</CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-2 font-display uppercase tracking-wider text-[10px] font-semibold">
                <Sparkles className="h-4 w-4 text-primary" /> Total Flashcards
              </CardDescription>
              <CardTitle className="text-3xl font-display font-extrabold">{stats?.totalFlashcards ?? 0}</CardTitle>
            </CardHeader>
          </Card>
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
            <Card>
              <CardContent className="py-12 text-center">
                <Sparkles className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                <p className="text-muted-foreground mb-4">No decks yet. Create your first deck to start studying!</p>
                <Button asChild>
                  <Link href={profile ? "/decks" : "/login"}>{profile ? "View All Decks" : "Sign In to Get Started"}</Link>
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {recentDecks.map((deck) => {
                const count = deck.flashcard_count ?? 0;
                return (
                  <Link key={deck.id} href={`/decks/${deck.id}`}>
                    <Card className="hover:border-primary/50 transition-colors h-full">
                      <CardHeader>
                        <CardTitle className="line-clamp-1">{deck.name}</CardTitle>
                        <CardDescription>
                          {count} {pluralize(count, "card")} · Updated {formatDate(deck.updated_at)}
                        </CardDescription>
                      </CardHeader>
                    </Card>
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
