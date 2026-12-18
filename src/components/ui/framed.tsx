import * as React from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  className?: string;
}

export function PageHeader({
  icon,
  title,
  subtitle,
  action,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-4 pb-6 border-b border-zinc-200 dark:border-zinc-800",
        className
      )}
    >
      <div className="flex items-center gap-4 min-w-0">
        {/* Corner-bracketed Icon Frame */}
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
          {icon}
        </div>

        <div className="min-w-0">
          <h1 className="text-3xl sm:text-4xl font-semibold font-display tracking-tight truncate">
            {title}
          </h1>
          {subtitle && (
            <p className="text-xs text-muted-foreground mt-1 font-display uppercase tracking-wider font-semibold truncate">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

interface FramedCardProps extends React.HTMLAttributes<HTMLDivElement> {
  corners?: "diagonal" | "all" | "none";
  interactive?: boolean;
}

export const FramedCard = React.forwardRef<HTMLDivElement, FramedCardProps>(
  ({ className, corners = "diagonal", interactive = false, children, ...props }, ref) => {
    return (
      <div
        ref={ref}
        className={cn(
          "relative border border-dashed border-zinc-400/75 dark:border-zinc-700/80 bg-card/75 dark:bg-zinc-950/55 backdrop-blur-sm transition-all duration-300",
          interactive &&
            "group hover:border-zinc-900 dark:hover:border-zinc-300 hover:shadow-[0_0_24px_-4px_rgba(228,228,231,0.22),inset_0_0_20px_-12px_rgba(228,228,231,0.16)]",
          className
        )}
        {...props}
      >
        {(corners === "diagonal" || corners === "all") && (
          <>
            <span
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute top-0 right-0 w-3.5 h-3.5 border-t-2 border-r-2 border-zinc-500/80 dark:border-zinc-400/80 transition-colors duration-300 z-10",
                interactive && "group-hover:border-zinc-950 dark:group-hover:border-white"
              )}
            />
            <span
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute bottom-0 left-0 w-3.5 h-3.5 border-b-2 border-l-2 border-zinc-500/80 dark:border-zinc-400/80 transition-colors duration-300 z-10",
                interactive && "group-hover:border-zinc-950 dark:group-hover:border-white"
              )}
            />
          </>
        )}
        {corners === "all" && (
          <>
            <span
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute top-0 left-0 w-3.5 h-3.5 border-t-2 border-l-2 border-zinc-500/80 dark:border-zinc-400/80 transition-colors duration-300 z-10",
                interactive && "group-hover:border-zinc-950 dark:group-hover:border-white"
              )}
            />
            <span
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute bottom-0 right-0 w-3.5 h-3.5 border-b-2 border-r-2 border-zinc-500/80 dark:border-zinc-400/80 transition-colors duration-300 z-10",
                interactive && "group-hover:border-zinc-950 dark:group-hover:border-white"
              )}
            />
          </>
        )}
        {children}
      </div>
    );
  }
);
FramedCard.displayName = "FramedCard";

interface FramedActionButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  line1: string;
  line2?: string;
}

export const FramedActionButton = React.forwardRef<
  HTMLButtonElement,
  FramedActionButtonProps
>(({ line1, line2, className, type = "button", ...props }, ref) => {
  return (
    <button
      ref={ref}
      type={type}
      className={cn(
        "group relative flex flex-col items-center justify-center w-16 h-16 sm:w-[72px] sm:h-[72px] shrink-0 border border-dashed border-zinc-400/75 dark:border-zinc-700/80 bg-card/50 dark:bg-zinc-950/40 hover:border-zinc-900 dark:hover:border-zinc-300 hover:bg-zinc-900/5 dark:hover:bg-white/[0.04] transition-all duration-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className
      )}
      {...props}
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
        {line1}
      </span>
      {line2 && (
        <span className="font-display text-xs sm:text-[13px] font-semibold leading-tight text-foreground group-hover:text-zinc-950 dark:group-hover:text-white">
          {line2}
        </span>
      )}
    </button>
  );
});
FramedActionButton.displayName = "FramedActionButton";
