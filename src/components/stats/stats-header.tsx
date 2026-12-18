import { BarChart3, Flame, Clock, Brain } from "lucide-react";
import { CardContent } from "@/components/ui/card";
import { PageHeader, FramedCard } from "@/components/ui/framed";
import { StreakStats, SummaryStats } from "@/actions/stats";
import { formatStatTime } from "@/lib/utils/stats-format";

interface StatsHeaderProps {
  summary: SummaryStats;
  streak: StreakStats;
  deckName?: string | null;
}

export function StatsHeader({ summary, streak, deckName }: StatsHeaderProps) {
  const timeString = formatStatTime(summary.totalTimeMs);

  return (
    <div className="space-y-6">
      {/* Scope Title */}
      <PageHeader
        icon={<BarChart3 className="h-7 w-7 sm:h-8 sm:w-8 text-primary" />}
        title={deckName ? deckName : "Global Statistics"}
        subtitle="Study Statistics"
      />

      {/* Summary Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
        {/* Total Studied */}
        <FramedCard>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="p-2.5 rounded-xl bg-primary/10 text-primary shrink-0">
              <Brain className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[10px] text-muted-foreground font-display uppercase tracking-wider font-semibold">Total Studied</p>
              <h3 className="text-lg md:text-xl font-semibold font-display tracking-tight mt-0.5 tabular-nums">
                {summary.totalStudied}
              </h3>
            </div>
          </CardContent>
        </FramedCard>

        {/* Study Time */}
        <FramedCard>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="p-2.5 rounded-xl bg-green-500/10 text-green-500 shrink-0">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[10px] text-muted-foreground font-display uppercase tracking-wider font-semibold">Total Study Time</p>
              <h3 className="text-lg md:text-xl font-semibold font-display tracking-tight mt-0.5 tabular-nums">
                {timeString}
              </h3>
            </div>
          </CardContent>
        </FramedCard>

        {/* Retention */}
        <FramedCard>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="p-2.5 rounded-xl bg-primary/10 text-primary shrink-0">
              <Brain className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[10px] text-muted-foreground font-display uppercase tracking-wider font-semibold">Average Retention</p>
              <h3 className="text-lg md:text-xl font-semibold font-display tracking-tight mt-0.5 tabular-nums">
                {summary.averageRetention}%
              </h3>
            </div>
          </CardContent>
        </FramedCard>

        {/* Streak */}
        <FramedCard>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="p-2.5 rounded-xl bg-orange-500/10 text-orange-500 shrink-0">
              <Flame className="h-5 w-5 animate-pulse" />
            </div>
            <div>
              <p className="text-[10px] text-muted-foreground font-display uppercase tracking-wider font-semibold">Streaks</p>
              <h3 className="text-lg md:text-xl font-semibold font-display tracking-tight mt-0.5 tabular-nums">
                {`${streak.currentStreak} ${streak.currentStreak === 1 ? "day" : "days"}`}
              </h3>
              <p className="text-[9px] text-muted-foreground/80 font-display uppercase tracking-wider font-semibold mt-0.5">
                {`Longest Streak: ${streak.longestStreak} ${streak.longestStreak === 1 ? "day" : "days"}`}
              </p>
            </div>
          </CardContent>
        </FramedCard>
      </div>
    </div>
  );
}
