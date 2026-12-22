"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { VisualMediaItem } from "@/lib/media/extract-visual-media";

interface VisualMediaCarouselProps {
  items: VisualMediaItem[];
  /** Changes when switching cards or flipping sides — resets active index to 0 */
  resetKey: string;
  /** Disable ArrowLeft/ArrowRight when a modal is open or this side is hidden */
  keyboardEnabled?: boolean;
}

// Consistent breathing room around the dashed frame + frame inner padding (p-2.5 = 20px total)
const PANE_HORIZONTAL_MARGIN = 40;
const PANE_VERTICAL_MARGIN = 40;
const FRAME_PADDING_TOTAL = 22;

export function VisualMediaCarousel({
  items,
  resetKey,
  keyboardEnabled = true,
}: VisualMediaCarouselProps) {
  const [index, setIndex] = useState(0);
  const [hoverZone, setHoverZone] = useState<"left" | "right" | null>(null);
  const [paneSize, setPaneSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [naturalSize, setNaturalSize] = useState<{
    src: string;
    width: number;
    height: number;
  } | null>(null);

  const paneRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const count = items.length;
  const hasMultiple = count > 1;
  const safeIndex = index < count ? index : 0;
  const current = count > 0 ? items[safeIndex] : null;
  const currentSrc = current?.src ?? "";
  const currentKind = current?.kind ?? "image";

  // Reset to first item whenever card or side changes
  useEffect(() => {
    setIndex(0);
    setHoverZone(null);
  }, [resetKey]);

  // Measure the Right Pane dynamically via ResizeObserver
  useEffect(() => {
    const el = paneRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setPaneSize({ width: rect.width, height: rect.height });
      }
    };

    updateSize();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateSize);
      return () => window.removeEventListener("resize", updateSize);
    }

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          setPaneSize({ width, height });
        }
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Zero aspect-ratio flash on media switch: immediately read cached dimensions or clear stale ones
  useEffect(() => {
    if (!currentSrc) {
      setNaturalSize(null);
      return;
    }

    if (currentKind === "image") {
      const img = imgRef.current;
      if (img && img.complete && img.naturalWidth > 0 && img.naturalHeight > 0) {
        setNaturalSize({
          src: currentSrc,
          width: img.naturalWidth,
          height: img.naturalHeight,
        });
      } else {
        setNaturalSize(null);
      }
    } else {
      const video = videoRef.current;
      if (video && video.videoWidth > 0 && video.videoHeight > 0) {
        setNaturalSize({
          src: currentSrc,
          width: video.videoWidth,
          height: video.videoHeight,
        });
      } else {
        setNaturalSize(null);
      }
    }
  }, [currentSrc, currentKind]);

  const goPrev = useCallback(() => {
    if (count <= 1) return;
    setIndex((prev) => (prev - 1 + count) % count);
  }, [count]);

  const goNext = useCallback(() => {
    if (count <= 1) return;
    setIndex((prev) => (prev + 1) % count);
  }, [count]);

  // ArrowLeft / ArrowRight keyboard navigation (wrap-around)
  useEffect(() => {
    if (!keyboardEnabled || !hasMultiple) return;

    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          target.isContentEditable
        ) {
          return;
        }
      }

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        goPrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        goNext();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [keyboardEnabled, hasMultiple, goPrev, goNext]);

  if (!current) return null;

  // Compute exact aspect-preserving upscaled/downscaled dimensions to fill the Right Pane
  const matchedNatural = naturalSize && naturalSize.src === current.src ? naturalSize : null;
  let fittedStyle: React.CSSProperties | undefined;

  if (matchedNatural && paneSize.width > 0 && paneSize.height > 0) {
    const availW = Math.max(80, paneSize.width - PANE_HORIZONTAL_MARGIN - FRAME_PADDING_TOTAL);
    const availH = Math.max(80, paneSize.height - PANE_VERTICAL_MARGIN - FRAME_PADDING_TOTAL);
    const scale = Math.min(availW / matchedNatural.width, availH / matchedNatural.height);
    const displayW = Math.max(1, Math.floor(matchedNatural.width * scale));
    const displayH = Math.max(1, Math.floor(matchedNatural.height * scale));
    fittedStyle = { width: `${displayW}px`, height: `${displayH}px` };
  }

  // Proximity detection anchored to the entire Right Pane's left/right edges
  const handlePaneMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!hasMultiple || !paneRef.current) return;
    const rect = paneRef.current.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;

    // On videos, leave the bottom strip clear so native HTML5 playback controls aren't obstructed
    if (current.kind === "video" && rect.height - relY < 60) {
      setHoverZone(null);
      return;
    }

    const edgeThreshold = Math.min(Math.max(rect.width * 0.22, 64), 140);
    if (relX <= edgeThreshold) {
      setHoverZone("left");
    } else if (rect.width - relX <= edgeThreshold) {
      setHoverZone("right");
    } else {
      setHoverZone(null);
    }
  };

  return (
    <div
      ref={paneRef}
      onMouseMove={handlePaneMouseMove}
      onMouseLeave={() => setHoverZone(null)}
      onClick={(e) => e.stopPropagation()}
      className="relative flex items-center justify-center w-full h-full min-h-0 p-5 select-none overflow-hidden"
    >
      {/* Content-hugging Flashtar dashed frame with crisp white top-right & bottom-left L-brackets */}
      <div className="relative inline-flex w-fit h-fit max-w-full max-h-full items-center justify-center p-2.5 border border-dashed border-zinc-700/80 bg-zinc-950/35 rounded-lg">
        {/* Top-right white L-shaped corner bracket */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-px -right-px w-4 h-4 border-t-2 border-r-2 border-zinc-200/90 rounded-tr-md"
        />
        {/* Bottom-left white L-shaped corner bracket */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-px -left-px w-4 h-4 border-b-2 border-l-2 border-zinc-200/90 rounded-bl-md"
        />

        {/* Visual media — scales cleanly up or down to fill Right Pane while preserving aspect ratio */}
        {current.kind === "image" ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            key={current.src}
            ref={imgRef}
            src={current.src}
            alt={current.alt || "Card visual media"}
            onLoad={(e) => {
              const { naturalWidth, naturalHeight } = e.currentTarget;
              if (naturalWidth > 0 && naturalHeight > 0) {
                setNaturalSize({
                  src: current.src,
                  width: naturalWidth,
                  height: naturalHeight,
                });
              }
            }}
            style={fittedStyle}
            className={cn(
              "block object-contain rounded-sm transition-opacity duration-150",
              fittedStyle
                ? "opacity-100"
                : "w-auto h-auto max-w-full max-h-[calc(100vh-17rem)] opacity-0"
            )}
          />
        ) : (
          <video
            key={current.src}
            ref={videoRef}
            src={current.src}
            controls
            playsInline
            preload="metadata"
            onLoadedMetadata={(e) => {
              const { videoWidth, videoHeight } = e.currentTarget;
              if (videoWidth > 0 && videoHeight > 0) {
                setNaturalSize({
                  src: current.src,
                  width: videoWidth,
                  height: videoHeight,
                });
              }
            }}
            style={fittedStyle}
            className={cn(
              "block object-contain rounded-sm bg-black",
              !fittedStyle && "w-auto h-auto max-w-full max-h-[calc(100vh-17rem)]"
            )}
            onClick={(e) => e.stopPropagation()}
          />
        )}

        {/* Subtle multi-item counter badge */}
        {hasMultiple && (
          <div className="pointer-events-none absolute top-3.5 left-3.5 z-10 rounded-md border border-zinc-700/80 bg-zinc-950/75 px-2 py-0.5 text-[11px] font-mono text-zinc-200 backdrop-blur-sm">
            {safeIndex + 1} / {count}
          </div>
        )}
      </div>

      {/* Fixed Right-Pane Edge Left Arrow (<) — never shifts when image width changes */}
      {hasMultiple && (
        <button
          type="button"
          aria-label="Previous media"
          onClick={(e) => {
            e.stopPropagation();
            goPrev();
          }}
          className={cn(
            "absolute left-3 top-1/2 -translate-y-1/2 z-20 flex h-10 w-10 items-center justify-center rounded-full",
            "border border-zinc-500/70 bg-zinc-950/75 text-zinc-100 backdrop-blur-sm shadow-lg",
            "hover:border-white hover:bg-zinc-900/90 hover:scale-105 transition-all duration-150 cursor-pointer",
            hoverZone === "left"
              ? "opacity-100 pointer-events-auto"
              : "opacity-0 pointer-events-none"
          )}
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
      )}

      {/* Fixed Right-Pane Edge Right Arrow (>) — never shifts when image width changes */}
      {hasMultiple && (
        <button
          type="button"
          aria-label="Next media"
          onClick={(e) => {
            e.stopPropagation();
            goNext();
          }}
          className={cn(
            "absolute right-3 top-1/2 -translate-y-1/2 z-20 flex h-10 w-10 items-center justify-center rounded-full",
            "border border-zinc-500/70 bg-zinc-950/75 text-zinc-100 backdrop-blur-sm shadow-lg",
            "hover:border-white hover:bg-zinc-900/90 hover:scale-105 transition-all duration-150 cursor-pointer",
            hoverZone === "right"
              ? "opacity-100 pointer-events-auto"
              : "opacity-0 pointer-events-none"
          )}
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}
