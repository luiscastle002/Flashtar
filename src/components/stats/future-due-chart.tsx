"use client";

import * as React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FutureDueBucket } from "@/actions/stats";
import { StatsTooltip } from "@/components/stats/stats-tooltip";
import { useChartLabelStrategy } from "@/hooks/use-chart-label-strategy";

const DUE_BUCKETS: Record<string, string> = {
  today: "Today",
  tomorrow: "Tomorrow",
  "2_days": "2 Days",
  "3_days": "3 Days",
  "4_7_days": "4-7 Days",
  "8_30_days": "8-30 Days",
  "30_plus_days": "30+ Days",
};

const DUE_BUCKETS_SHORT: Record<string, string> = {
  today: "Today",
  tomorrow: "Tmrw",
  "2_days": "2d",
  "3_days": "3d",
  "4_7_days": "4-7d",
  "8_30_days": "8-30d",
  "30_plus_days": "30d+",
};

interface FutureDueChartProps {
  data: FutureDueBucket[];
}

export function FutureDueChart({ data }: FutureDueChartProps) {
  const { containerRef, isNarrow } = useChartLabelStrategy({ threshold: 480 });

  const [tooltip, setTooltip] = React.useState<{
    targetElement: Element | null;
    content: React.ReactNode;
    visible: boolean;
  }>({ targetElement: null, content: "", visible: false });

  // Calculate coordinates and dimensions
  const chartHeight = 180;
  const chartWidth = 440;
  const paddingLeft = 40;
  const paddingBottom = 40;
  const paddingTop = 20;

  const maxCount = React.useMemo(() => {
    const counts = data.map((d) => d.count);
    return Math.max(...counts, 5); // Fallback to 5 to avoid division by zero / tiny scale
  }, [data]);

  const barWidth = 32;
  const totalBarCount = data.length;
  
  // Calculate gap between bars
  const gap = (chartWidth - totalBarCount * barWidth) / (totalBarCount + 1);

  const handleMouseEnter = (
    e: React.MouseEvent<SVGRectElement>,
    count: number,
    label: string
  ) => {
    setTooltip({
      targetElement: e.currentTarget,
      content: `${count} ${count === 1 ? "card" : "cards"} due (${label})`,
      visible: true,
    });
  };

  const handleMouseLeave = () => {
    setTooltip((prev) => ({ ...prev, visible: false }));
  };

  return (
    <Card className="bg-background/40 backdrop-blur-md border-muted/30 relative">
      <CardHeader>
        <CardTitle className="text-lg font-bold flex items-center gap-2">
          Future Due
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div ref={containerRef} className="w-full relative select-none">
          {/* Responsive SVG viewBox */}
          <svg
            viewBox={`0 0 ${chartWidth + paddingLeft + 20} ${chartHeight + paddingTop + paddingBottom}`}
            className="w-full h-auto overflow-visible"
          >
            {/* Grid lines */}
            {[0, 0.25, 0.5, 0.75, 1].map((ratio, i) => {
              const y = paddingTop + chartHeight - ratio * chartHeight;
              const val = Math.round(ratio * maxCount);
              return (
                <g key={i} className="opacity-40">
                  <line
                    x1={paddingLeft}
                    y1={y}
                    x2={paddingLeft + chartWidth}
                    y2={y}
                    className="stroke-muted/40 stroke-1 stroke-dasharray-[2,2]"
                    strokeDasharray="4 4"
                  />
                  <text
                    x={paddingLeft - 8}
                    y={y + 3}
                    textAnchor="end"
                    className="text-[9px] fill-muted-foreground font-medium tabular-nums"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Bars and labels */}
            {data.map((item, idx) => {
              const barHeight = (item.count / maxCount) * chartHeight;
              const x = paddingLeft + gap + idx * (barWidth + gap);
              const y = paddingTop + chartHeight - barHeight;
              
              const fullLabel = DUE_BUCKETS[item.bucket] ?? item.bucket;
              const xAxisLabel = isNarrow
                ? (DUE_BUCKETS_SHORT[item.bucket] ?? fullLabel)
                : fullLabel;

              return (
                <g key={idx}>
                  {/* Bar Background (for full height hover zone) */}
                  <rect
                    x={x - gap / 4}
                    y={paddingTop}
                    width={barWidth + gap / 2}
                    height={chartHeight}
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={(e) => handleMouseEnter(e, item.count, fullLabel)}
                    onMouseLeave={handleMouseLeave}
                  />

                  {/* Visual Bar */}
                  <rect
                    x={x}
                    y={y}
                    width={barWidth}
                    height={Math.max(barHeight, 2)} // Guarantee a sliver of height for visibility if count is 0
                    rx={3}
                    className={`transition-all duration-300 cursor-pointer ${
                      item.count > 0
                        ? "fill-zinc-700 hover:fill-zinc-950 dark:fill-zinc-300 dark:hover:fill-white"
                        : "fill-zinc-200 hover:fill-zinc-300 dark:fill-zinc-800/70 dark:hover:fill-zinc-700"
                    }`}
                    onMouseEnter={(e) => handleMouseEnter(e, item.count, fullLabel)}
                    onMouseLeave={handleMouseLeave}
                  />

                  {/* X Axis Label */}
                  <text
                    x={x + barWidth / 2}
                    y={paddingTop + chartHeight + 16}
                    textAnchor="middle"
                    className="text-[10px] fill-muted-foreground font-medium"
                  >
                    {xAxisLabel}
                  </text>
                </g>
              );
            })}

            {/* Bottom Border */}
            <line
              x1={paddingLeft}
              y1={paddingTop + chartHeight}
              x2={paddingLeft + chartWidth}
              y2={paddingTop + chartHeight}
              className="stroke-muted/50 stroke-1"
            />
          </svg>
        </div>

        {/* Dynamic Tooltip */}
        <StatsTooltip
          targetElement={tooltip.targetElement}
          visible={tooltip.visible}
          content={tooltip.content}
        />
      </CardContent>
    </Card>
  );
}
