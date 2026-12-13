"use client";

import { useRouter } from "next/navigation";
import { CreateStudyDeckButton } from "@/components/study/create-study-deck-button";

interface EmptyStudyStateProps {
  isGuest?: boolean;
}

export function EmptyStudyState({ isGuest = false }: EmptyStudyStateProps) {
  const router = useRouter();

  const plusTriggerButton = (
    <button
      type="button"
      onClick={isGuest ? () => router.push("/login") : undefined}
      aria-label="Create a new study deck"
      className="group relative flex items-center justify-center rounded-3xl p-2 cursor-pointer transition-transform duration-300 ease-out hover:scale-[1.04] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/80 focus-visible:ring-offset-4 focus-visible:ring-offset-background"
    >
              {/* Subtle blue hover glow behind the + silhouette */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-4 rounded-full bg-blue-500/0 blur-3xl transition-colors duration-300 group-hover:bg-blue-500/20"
              />

              <svg
                viewBox="0 0 280 292"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="relative w-56 h-56 sm:w-64 sm:h-64 md:w-72 md:h-72 drop-shadow-[0_0_0px_rgba(59,130,246,0)] transition-[filter] duration-300 group-hover:drop-shadow-[0_0_24px_rgba(59,130,246,0.35)]"
              >
                {/* Unified unfolded '+' cross silhouette */}
                <path
                  d="M 106 14 H 174 Q 184 14 184 24 V 96 H 256 Q 266 96 266 106 V 174 Q 266 184 256 184 H 184 V 248 Q 184 258 174 258 H 106 Q 96 258 96 248 V 184 H 24 Q 14 184 14 174 V 106 Q 14 96 24 96 H 96 V 24 Q 96 14 106 14 Z"
                  className="fill-slate-900/65 stroke-slate-400/80 transition-colors duration-300 group-hover:fill-slate-900/85 group-hover:stroke-blue-400"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />

                {/* Subtle inward fold ticks at the 4 inner cross corners */}
                <g
                  className="stroke-slate-400/65 transition-colors duration-300 group-hover:stroke-blue-400/90"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                >
                  <line x1="96" y1="96" x2="104" y2="104" />
                  <line x1="184" y1="96" x2="176" y2="104" />
                  <line x1="184" y1="184" x2="176" y2="176" />
                  <line x1="96" y1="184" x2="104" y2="176" />
                </g>

                {/* TOP ARM: Index card holder / clipboard top with small cards inside */}
                <g
                  className="stroke-slate-400/70 transition-colors duration-300 group-hover:stroke-blue-300/90"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {/* Rounded slot cutout at top */}
                  <path d="M 120 24 Q 120 31 127 31 H 153 Q 160 31 160 24" strokeWidth="2" />
                  {/* Tiny header note lines */}
                  <line x1="118" y1="42" x2="146" y2="42" opacity="0.65" />
                  <line x1="118" y1="47" x2="136" y2="47" opacity="0.45" />
                  {/* Back small index card */}
                  <rect
                    x="114"
                    y="55"
                    width="28"
                    height="18"
                    rx="2.5"
                    className="fill-slate-950/60"
                  />
                  {/* Front overlapping index card */}
                  <rect
                    x="126"
                    y="62"
                    width="38"
                    height="25"
                    rx="2.5"
                    className="fill-slate-900/90"
                  />
                  <line x1="132" y1="70" x2="158" y2="70" opacity="0.55" />
                  <line x1="132" y1="77" x2="150" y2="77" opacity="0.4" />
                </g>

                {/* RIGHT ARM: Lined / ruled paper sheet */}
                <g
                  className="stroke-slate-400/55 transition-colors duration-300 group-hover:stroke-blue-300/75"
                  strokeWidth="1.25"
                  strokeLinecap="round"
                >
                  {/* Vertical ruled sheet lines */}
                  <line x1="193" y1="98" x2="193" y2="182" />
                  <line x1="201" y1="98" x2="201" y2="182" />
                  <line x1="209" y1="98" x2="209" y2="182" />
                  <line x1="217" y1="98" x2="217" y2="182" />
                  <line x1="225" y1="98" x2="225" y2="182" />
                  <line x1="233" y1="98" x2="233" y2="182" />
                  <line x1="241" y1="98" x2="241" y2="182" />
                  <line x1="249" y1="98" x2="249" y2="182" />
                  <line x1="257" y1="99" x2="257" y2="181" />
                  {/* Horizontal margin rule */}
                  <line x1="185" y1="112" x2="265" y2="112" opacity="0.85" />
                </g>

                {/* LEFT ARM: Boxed / stacked paper divider lines */}
                <g
                  className="stroke-slate-400/65 transition-colors duration-300 group-hover:stroke-blue-300/85"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {/* Side spine / edge tab */}
                  <rect
                    x="21"
                    y="108"
                    width="5.5"
                    height="64"
                    rx="2"
                    className="fill-slate-800/70"
                  />
                  {/* Stacked vertical paper divider lines */}
                  <line x1="35" y1="126" x2="35" y2="170" />
                  <line x1="45" y1="120" x2="45" y2="170" opacity="0.85" />
                  <line x1="55" y1="130" x2="55" y2="170" opacity="0.75" />
                  <line x1="65" y1="118" x2="65" y2="170" opacity="0.85" />
                  <line x1="75" y1="124" x2="75" y2="170" opacity="0.7" />
                  <line x1="85" y1="134" x2="85" y2="168" opacity="0.55" />
                </g>

                {/* BOTTOM ARM: Tied paper wrapper / ribbon flap */}
                <g
                  className="stroke-slate-400/75 transition-colors duration-300 group-hover:stroke-blue-300/95"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {/* Subtle paper crease marks */}
                  <path d="M 110 198 L 118 193 M 112 212 L 122 206 M 156 202 L 166 196 M 148 220 L 162 212 M 120 226 L 130 222" opacity="0.4" />
                  {/* Curved wrapper flap */}
                  <path d="M 97 250 Q 140 232 183 250" strokeWidth="1.8" />
                  {/* Ribbon tail hanging below the bottom edge */}
                  <path
                    d="M 139 246 L 134 278 Q 140 282 146 278 L 141 246"
                    className="fill-slate-900/90"
                    strokeWidth="1.8"
                  />
                  {/* Center tie knot / clasp */}
                  <circle
                    cx="140"
                    cy="243"
                    r="4.5"
                    className="fill-slate-300 stroke-slate-900 transition-colors duration-300 group-hover:fill-blue-400"
                    strokeWidth="1.6"
                  />
                </g>

                {/* CENTER: Clear "New Deck" label */}
                <text
                  x="140"
                  y="136"
                  textAnchor="middle"
                  className="fill-slate-100 font-display text-[17px] font-semibold tracking-wide transition-colors duration-300 group-hover:fill-blue-100"
                >
                  New
                </text>
                <text
                  x="140"
                  y="157"
                  textAnchor="middle"
                  className="fill-slate-100 font-display text-[17px] font-semibold tracking-wide transition-colors duration-300 group-hover:fill-blue-100"
                >
                  Deck
                </text>
              </svg>
    </button>
  );

  return (
    <div className="relative flex flex-col justify-between w-full min-h-[calc(100vh-12.5rem)] rounded-3xl border-2 border-dashed border-slate-700/70 bg-slate-950/20 p-6 sm:p-10">
      {/* Top balance spacer so the + button sits dead-center vertically on desktop */}
      <div className="hidden sm:block sm:flex-1" aria-hidden="true" />

      {/* Center Interactive + Button */}
      <div className="flex flex-1 items-center justify-center py-8 sm:py-4">
        {isGuest ? (
          plusTriggerButton
        ) : (
          <CreateStudyDeckButton trigger={plusTriggerButton} />
        )}
      </div>

      {/* Bottom-Left Copy (padded right to leave room for the floating companion) */}
      <div className="flex-1 flex flex-col justify-end pr-16 sm:pr-24 pt-6 sm:pt-0">
        <div className="max-w-md space-y-1.5">
          <h2 className="text-xl sm:text-2xl font-semibold font-display tracking-tight text-foreground">
            No study decks yet
          </h2>
          <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
            Create a study deck or import it yourself, it&apos;s really easy!
          </p>
        </div>
      </div>
    </div>
  );
}
