import { cookies } from "next/headers";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { getProfile } from "@/lib/queries/user";
import {
  getSelectorDecks,
  getStatsDashboardData,
  type StreakStats,
  type SummaryStats,
  type CalendarDay,
  type FutureDueBucket,
} from "@/actions/stats";
import { StatsHeader } from "@/components/stats/stats-header";
import { StatsDeckSelector } from "@/components/stats/stats-deck-selector";
import { StudyCalendar } from "@/components/stats/study-calendar";
import { FutureDueChart } from "@/components/stats/future-due-chart";

export const metadata = {
  title: "Study Statistics — Flashtar",
};

export default async function StatsGlobalPage() {
  const profile = await getProfile();

  let decks: Awaited<ReturnType<typeof getSelectorDecks>> = [];
  let streak: StreakStats = { currentStreak: 0, longestStreak: 0 };
  let summary: SummaryStats = { totalStudied: 0, totalTimeMs: 0, averageRetention: 0 };
  let calendar: CalendarDay[] = [];
  let futureDue: FutureDueBucket[] = [];

  if (profile) {
    const cookieStore = await cookies();
    const timezone = cookieStore.get("USER_TIMEZONE")?.value || "UTC";

    const [selectorDecks, statsData] = await Promise.all([
      getSelectorDecks(),
      getStatsDashboardData(null, timezone),
    ]);

    decks = selectorDecks;
    streak = statsData.streak;
    summary = statsData.summary;
    calendar = statsData.calendar;
    futureDue = statsData.futureDue;
  }

  return (
    <DashboardShell currentPath="/stats" profile={profile}>
      <div className="w-full space-y-6 px-1 sm:px-2">
        {/* Header Summary */}
        <StatsHeader summary={summary} streak={streak} deckName={null} />

        {/* Deck Selector */}
        <StatsDeckSelector decks={decks} selectedDeckId={null} />

        {/* Heatmap & Future Due Charts */}
        <div className="space-y-6">
          <StudyCalendar data={calendar} />
          <FutureDueChart data={futureDue} />
        </div>
      </div>
    </DashboardShell>
  );
}
