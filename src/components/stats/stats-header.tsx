import { BarChart3, Flame, Clock, Brain } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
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
      <div>
        <h1 className="text-2xl md:text-3xl font-semibold font-display tracking-tight flex items-center gap-3">
          <BarChart3 className="h-7 w-7 text-primary" />
          {deckName ? deckName : "Global Statistics"}
        </h1>
        <p className="text-muted-foreground mt-1">Study Statistics</p>
      </div>

      {/* Summary Cards Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {/* Total Studied */}
        <Card className="bg-background/40 backdrop-blur-md border-muted/30">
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
        </Card>

        {/* Study Time */}
        <Card className="bg-background/40 backdrop-blur-md border-muted/30">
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
        </Card>

        {/* Retention */}
        <Card className="bg-background/40 backdrop-blur-md border-muted/30">
          <CardContent className="p-4 flex items-center gap-4">
            <div className="p-2.5 rounded-xl bg-blue-500/10 text-blue-500 shrink-0">
              <Brain className="h-5 w-5 text-blue-500" />
            </div>
            <div>
              <p className="text-[10px] text-muted-foreground font-display uppercase tracking-wider font-semibold">Average Retention</p>
              <h3 className="text-lg md:text-xl font-semibold font-display tracking-tight mt-0.5 tabular-nums">
                {summary.averageRetention}%
              </h3>
            </div>
          </CardContent>
        </Card>

        {/* Streak */}
        <Card className="bg-background/40 backdrop-blur-md border-muted/30">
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
        </Card>
      </div>
    </div>
  );
}
