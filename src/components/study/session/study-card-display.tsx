"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { Flag, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { updateStudyCard } from "@/actions/imports";
import type { StudyCard, CardAudio } from "@/types";
import { cn } from "@/lib/utils";
import { parseHtmlContent } from "@/lib/media/html-parser";
import { resolveAudioUrl } from "@/lib/media/audio-resolver";
import { sanitizeSentenceHtml } from "@/lib/storage/sanitize-sentence";
import { hasRubyFurigana, parseFuriganaToHtml } from "@/lib/language/furigana";
import { extractSideVisualMedia } from "@/lib/media/extract-visual-media";
import { VisualMediaCarousel } from "@/components/study/session/visual-media-carousel";

interface CustomWindow extends Window {
  playFlashtarAudio?: (url: string) => void;
}

interface StudyCardDisplayProps {
  card: StudyCard;
  isFlipped: boolean;
  onFlip: () => void;
  autoplayAudioFront?: boolean;
  autoplayAudioBack?: boolean;
  /** When true (course mode): suppresses audio play button on the front face */
  isCourse?: boolean;
  /** Optional override for persisting flag changes (used for multi-storage slots) */
  onToggleFlag?: (card: StudyCard, newValue: boolean) => Promise<void> | void;
  /** Rating controls (ConfidenceBar or ClassicButtons) rendered inside the Back footer bar */
  backFooterCenter?: React.ReactNode;
  /** When true (e.g. Edit/Suspend/Delete dialog open), pauses carousel ArrowLeft/ArrowRight shortcuts */
  disableMediaShortcuts?: boolean;
}

function getAudioUrl(audio: CardAudio, cardUpdatedAt: string): string {
  const fileId = audio.audio_files?.file_id;
  if (!fileId) return "";

  const provider = audio.audio_files?.provider;
  if (provider === "url" || fileId.startsWith("http://") || fileId.startsWith("https://")) {
    if (fileId.startsWith("audio/") || fileId.startsWith("http://") || fileId.startsWith("https://")) {
      return resolveAudioUrl(fileId);
    }
    if (fileId.startsWith("/")) {
      return fileId;
    }
    return `/api/media/proxy?url=${encodeURIComponent(fileId)}`;
  }

  const cacheBuster = new Date(cardUpdatedAt).getTime();
  return `/api/integrations/google/audio/${fileId}?v=${cacheBuster}`;
}

const CARD_STATE_LABELS: Record<string, string> = {
  new: "New",
  learn: "Learning",
  review: "Review",
  suspended: "Suspended",
  buried: "Buried",
  leech: "Leech",
};

function getPlainTextLength(html: string | null | undefined): number {
  if (!html) return 0;
  return html
    .replace(/<[^>]*>/g, "")
    .replace(/\[sound:[^\]]*\]/gi, "")
    .replace(/\s+/g, " ")
    .trim().length;
}

function getFrontFontClass(charLen: number, hasSplitPane: boolean): string {
  if (charLen <= 12) {
    return hasSplitPane
      ? "text-3xl sm:text-4xl md:text-5xl leading-snug"
      : "text-4xl sm:text-5xl md:text-6xl leading-snug";
  }
  if (charLen <= 35) {
    return hasSplitPane
      ? "text-2xl sm:text-3xl md:text-4xl leading-snug"
      : "text-3xl sm:text-4xl md:text-5xl leading-snug";
  }
  if (charLen <= 80) {
    return hasSplitPane
      ? "text-xl sm:text-2xl leading-relaxed"
      : "text-2xl sm:text-3xl leading-relaxed";
  }
  if (charLen <= 180) {
    return hasSplitPane
      ? "text-base sm:text-lg leading-relaxed"
      : "text-lg sm:text-xl leading-relaxed";
  }
  return hasSplitPane
    ? "text-sm sm:text-base leading-relaxed"
    : "text-base sm:text-lg leading-relaxed";
}

function getBackFontClass(charLen: number, hasSplitPane: boolean): string {
  if (charLen <= 20) {
    return hasSplitPane
      ? "text-2xl sm:text-3xl md:text-4xl leading-snug"
      : "text-3xl sm:text-4xl md:text-5xl leading-snug";
  }
  if (charLen <= 60) {
    return hasSplitPane
      ? "text-xl sm:text-2xl leading-relaxed"
      : "text-2xl sm:text-3xl leading-relaxed";
  }
  if (charLen <= 140) {
    return hasSplitPane
      ? "text-base sm:text-xl leading-relaxed"
      : "text-lg sm:text-2xl leading-relaxed";
  }
  return hasSplitPane
    ? "text-sm sm:text-base leading-relaxed"
    : "text-base sm:text-lg leading-relaxed";
}

function getSentenceFontClass(charLen: number): string {
  if (charLen <= 40) return "text-lg sm:text-xl leading-relaxed";
  if (charLen <= 110) return "text-base sm:text-lg leading-relaxed";
  return "text-sm sm:text-base leading-relaxed";
}

export function StudyCardDisplay({
  card,
  isFlipped,
  onFlip,
  autoplayAudioFront = false,
  autoplayAudioBack = false,
  isCourse = false,
  onToggleFlag,
  backFooterCenter,
  disableMediaShortcuts = false,
}: StudyCardDisplayProps) {
  const [flagged, setFlagged] = useState(card.is_flagged);

  useEffect(() => {
    setFlagged(card.is_flagged);
  }, [card.is_flagged]);

  const sharedAudioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    sharedAudioRef.current = new Audio();
    return () => {
      if (sharedAudioRef.current) {
        sharedAudioRef.current.pause();
        sharedAudioRef.current = null;
      }
    };
  }, []);

  const resolvePlayableAudios = (side: "front" | "back"): CardAudio[] => {
    const dbAudios = card.audios?.filter((a) => a.side === side) || [];
    const htmlContent = side === "front" ? card.front : card.back;

    const remoteAudios: CardAudio[] = [];
    if (htmlContent) {
      const mediaRegex = /<div\s+([^>]*data-type="media-attachment"[^>]*)>([\s\S]*?)<\/div>/g;
      let match;
      while ((match = mediaRegex.exec(htmlContent)) !== null) {
        const attributesStr = match[1];
        const getAttr = (name: string) => {
          const matchAttr =
            attributesStr.match(new RegExp(`data-${name}="([^"]*)"`)) ||
            attributesStr.match(new RegExp(`${name}="([^"]*)"`));
          return matchAttr ? matchAttr[1] : "";
        };

        const src = getAttr("src");
        const mediaType = getAttr("media-type") || "image";

        if (mediaType === "audio" && src) {
          remoteAudios.push({
            side,
            original_filename: src.split("/").pop() || "Remote Audio",
            normalized_filename: null,
            audio_files: {
              file_id: src,
              provider: "url",
              voice_id: "",
              language: "",
              duration_seconds: null,
            },
          });
        }
      }
    }

    const directAudio: CardAudio[] =
      side === "back" && card.audio_url
        ? [
            {
              id: `direct-${card.id}`,
              side: "back",
              original_filename: "Audio",
              normalized_filename: null,
              audio_files: {
                file_id: card.audio_url,
                provider: "url",
                voice_id: "",
                language: "",
                duration_seconds: null,
              },
            },
          ]
        : [];

    const combined = [...dbAudios, ...remoteAudios, ...directAudio];
    const seen = new Set<string>();
    return combined.filter((a) => {
      const fid = a.audio_files?.file_id;
      if (!fid || seen.has(fid)) return false;
      seen.add(fid);
      return true;
    });
  };

  const playAudioSequence = (audios: CardAudio[]) => {
    if (!sharedAudioRef.current) return;
    sharedAudioRef.current.pause();

    const playNext = (index: number) => {
      if (index >= audios.length || !sharedAudioRef.current) return;
      const url = getAudioUrl(audios[index], card.updated_at);
      if (!url) {
        playNext(index + 1);
        return;
      }

      sharedAudioRef.current.src = url;
      sharedAudioRef.current.load();
      sharedAudioRef.current
        .play()
        .then(() => {
          if (sharedAudioRef.current) {
            sharedAudioRef.current.onended = () => playNext(index + 1);
          }
        })
        .catch((e) => {
          console.error("Autoplay failed:", e);
          playNext(index + 1);
        });
    };
    playNext(0);
  };

  const handleManualPlay = (url: string) => {
    if ((window as CustomWindow).playFlashtarAudio) {
      (window as CustomWindow).playFlashtarAudio!(url);
    } else if (sharedAudioRef.current) {
      sharedAudioRef.current.pause();
      sharedAudioRef.current.src = url;
      sharedAudioRef.current.load();
      sharedAudioRef.current.play().catch((err) => console.error("Error playing audio:", err));
    }
  };

  useEffect(() => {
    (window as CustomWindow).playFlashtarAudio = (url: string) => {
      if (!sharedAudioRef.current || !url) return;
      const audio = sharedAudioRef.current;
      audio.pause();
      audio.onended = null;
      audio.src = url;
      audio.load();
      audio.play().catch((e) => {
        const isRemoteDirect =
          (url.startsWith("http://") || url.startsWith("https://")) &&
          !url.includes("localhost") &&
          !url.includes("127.0.0.1");
        if (isRemoteDirect) {
          audio.src = `/api/media/proxy?url=${encodeURIComponent(url)}`;
          audio.load();
          audio.play().catch((proxyErr) => console.error("Manual play failed:", proxyErr));
        } else {
          console.error("Manual play failed:", e);
        }
      });
    };

    return () => {
      delete (window as CustomWindow).playFlashtarAudio;
    };
  }, []);

  // Autoplay front audio when card changes
  useEffect(() => {
    if (!autoplayAudioFront) return;
    const frontAudios = resolvePlayableAudios("front");
    playAudioSequence(frontAudios);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.id, autoplayAudioFront]);

  // Autoplay back audio when card is flipped
  useEffect(() => {
    if (!isFlipped || !autoplayAudioBack) return;
    const backAudios = resolvePlayableAudios("back");
    playAudioSequence(backAudios);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.id, isFlipped, autoplayAudioBack]);

  async function handleFlag() {
    const newValue = !flagged;
    setFlagged(newValue);
    if (onToggleFlag) {
      await onToggleFlag(card, newValue);
    } else {
      await updateStudyCard(card.id, { is_flagged: newValue });
    }
  }

  const processHtml = (html: string, side: "front" | "back") => {
    if (!html) return "";

    const spanRegex =
      /<span\s+[^>]*data-type="audio"[^>]*data-audio-id="([^"]+)"[^>]*>([\s\S]*?)<\/span>/g;
    let processed = html.replace(spanRegex, (_match, audioId) => {
      const matchedAudio = card.audios?.find((a) => a.id === audioId);
      if (matchedAudio) {
        const url = getAudioUrl(matchedAudio, card.updated_at);
        if (!url) return "";
        const filename = matchedAudio.original_filename || "audio";

        return `<button 
          class="inline-flex items-center justify-center p-1.5 rounded-md bg-primary/10 text-primary hover:bg-primary/20 transition mx-1 align-middle cursor-pointer" 
          onclick="event.stopPropagation(); if (window.playFlashtarAudio) { window.playFlashtarAudio('${url}'); } else { new Audio('${url}').play().catch(e => console.error(e)); }" 
          title="Play ${filename}"
          type="button"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:middle;"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>
        </button>`;
      }
      return "";
    });

    const legacyRegex = /\[sound:([^\]]+)\]/g;
    processed = processed.replace(legacyRegex, (_match, filename) => {
      const normalized = filename.trim().toLowerCase().normalize("NFC");
      const matchedAudio = card.audios?.find(
        (a) =>
          a.side === side &&
          (a.normalized_filename === normalized || a.original_filename === normalized)
      );

      if (matchedAudio) {
        const url = getAudioUrl(matchedAudio, card.updated_at);
        if (!url) return "";

        return `<button 
          class="inline-flex items-center justify-center p-1.5 rounded-md bg-primary/10 text-primary hover:bg-primary/20 transition mx-1 align-middle cursor-pointer" 
          onclick="event.stopPropagation(); if (window.playFlashtarAudio) { window.playFlashtarAudio('${url}'); } else { new Audio('${url}').play().catch(e => console.error(e)); }" 
          title="Play ${filename}"
          type="button"
        >
          <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:middle;"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>
        </button>`;
      }

      return "";
    });

    return processed;
  };

  const renderPlayButton = (side: "front" | "back") => {
    const sideAudios = card.audios?.filter((a) => a.side === side) || [];
    const directUrl = side === "back" ? card.audio_url : null;

    const html = side === "front" ? card.front : card.back;
    if (
      !directUrl &&
      (sideAudios.length === 0 || html.includes("[sound:") || html.includes('data-type="audio"'))
    ) {
      return null;
    }

    const url = directUrl || (sideAudios[0] ? getAudioUrl(sideAudios[0], card.updated_at) : "");
    if (!url) return null;

    return (
      <Button
        variant="outline"
        size="icon"
        className="h-9 w-9 rounded-full bg-primary/10 text-primary hover:bg-primary/20 transition mx-auto mt-2"
        onClick={(e) => {
          e.stopPropagation();
          handleManualPlay(url);
        }}
        title="Play audio"
        aria-label="Play audio"
        type="button"
      >
        <Volume2 className="h-4 w-4" />
      </Button>
    );
  };

  // Extract visual media per side so left pane has zero duplicate <img>/<video>
  const frontExtracted = useMemo(() => extractSideVisualMedia(card, "front"), [card]);
  const backExtracted = useMemo(() => extractSideVisualMedia(card, "back"), [card]);

  const sanitizedSentence = sanitizeSentenceHtml(parseFuriganaToHtml(card.sentence));
  const sanitizedReading = sanitizeSentenceHtml(parseFuriganaToHtml(card.reading));
  const readingHasRuby = hasRubyFurigana(sanitizedReading);

  const normalizeCompareText = (str: string | null | undefined) =>
    (str ?? "")
      .replace(/<[^>]*>/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();

  const normalizedBack = normalizeCompareText(backExtracted.cleanedHtml);
  const normalizedDef = normalizeCompareText(card.definition);
  const showDistinctDefinition =
    Boolean(card.definition?.trim()) && normalizedDef !== normalizedBack;

  const activeSide = isFlipped ? "back" : "front";
  const activeVisualMedia = isFlipped
    ? backExtracted.visualMedia
    : frontExtracted.visualMedia;
  const hasSplitPane = activeVisualMedia.length > 0;
  const resetKey = `${card.id}-${activeSide}`;

  const frontCharLen = getPlainTextLength(frontExtracted.cleanedHtml);
  const backCharLen = getPlainTextLength(backExtracted.cleanedHtml);
  const sentenceCharLen = getPlainTextLength(card.sentence);

  return (
    <div
      key={resetKey}
      className={cn(
        "relative flex-1 min-h-0 flex flex-col rounded-2xl border border-zinc-800/90 bg-card/90 shadow-sm",
        "animate-in fade-in zoom-in-[0.995] duration-150 overflow-visible"
      )}
    >
      {/* Card Body: Adaptive Single-Column vs Split-Pane */}
      <div
        className={cn(
          "flex-1 min-h-0 w-full",
          hasSplitPane
            ? "grid grid-cols-1 lg:grid-cols-2"
            : "flex flex-col"
        )}
      >
        {/* Left Pane (or Full-Width Pane when no visual media) — flex-1 ensures full height for vertical centering */}
        <div
          className={cn(
            "flex-1 flex flex-col min-h-0 w-full",
            hasSplitPane && "lg:border-r lg:border-zinc-800/80"
          )}
        >
          {/* Back-side compact prompt header inside the Left Pane */}
          {isFlipped && (
            <div className="px-5 py-2.5 border-b border-zinc-800/70 bg-muted/25 rounded-tl-2xl flex items-center justify-between gap-2 shrink-0">
              <div className="text-xs sm:text-sm text-muted-foreground text-center line-clamp-1 flex-1">
                {parseHtmlContent(processHtml(frontExtracted.cleanedHtml, "front"), {
                  isPreview: true,
                })}
              </div>
              {!card.front.includes("[sound:") &&
                !card.front.includes('data-type="audio"') &&
                card.audios?.some((a) => a.side === "front") && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 rounded-full hover:bg-muted text-muted-foreground shrink-0"
                    onClick={(e) => {
                      e.stopPropagation();
                      const frontAudios = card.audios?.filter((a) => a.side === "front") || [];
                      if (frontAudios[0]) {
                        const url = getAudioUrl(frontAudios[0], card.updated_at);
                        if (url) handleManualPlay(url);
                      }
                    }}
                    type="button"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                  </Button>
                )}
            </div>
          )}

          {/* Main Text & Audio Content — overflow-safe vertical centering with draggable scrollbar on long text */}
          <div className="flex-1 min-h-0 overflow-y-auto scrollbar-thin px-6 sm:px-10 py-6 flex flex-col">
            <div className="my-auto w-full text-center flex flex-col justify-center items-center gap-4">
              {!isFlipped ? (
                <>
                  {/* Front Content */}
                  <div
                    className={cn(
                      "text-center font-medium max-w-2xl whitespace-pre-wrap break-words mx-auto select-text",
                      getFrontFontClass(frontCharLen, hasSplitPane)
                    )}
                  >
                    {parseHtmlContent(processHtml(frontExtracted.cleanedHtml, "front"))}
                  </div>
                  {sanitizedSentence && (
                    <div
                      className={cn(
                        "text-muted-foreground max-w-2xl mx-auto px-2 select-text [&_rt]:text-[0.52em] [&_rt]:font-normal [&_rt]:text-zinc-400 [&_rt]:select-none",
                        getSentenceFontClass(sentenceCharLen)
                      )}
                      dangerouslySetInnerHTML={{ __html: sanitizedSentence }}
                    />
                  )}
                  {!isCourse && renderPlayButton("front")}
                </>
              ) : (
                <>
                  {/* Back Content */}
                  {sanitizedReading && (
                    <div
                      className={cn(
                        "tracking-wide select-text",
                        readingHasRuby
                          ? "text-2xl sm:text-3xl font-medium text-zinc-100 leading-[2.1] [&_rt]:text-[0.48em] [&_rt]:font-normal [&_rt]:text-zinc-400 [&_rt]:tracking-normal [&_rt]:select-none"
                          : "text-sm sm:text-base font-medium text-zinc-400"
                      )}
                      dangerouslySetInnerHTML={{ __html: sanitizedReading }}
                    />
                  )}

                  {backExtracted.cleanedHtml && (
                    <div
                      className={cn(
                        "text-center font-medium max-w-2xl whitespace-pre-wrap break-words mx-auto select-text",
                        getBackFontClass(backCharLen, hasSplitPane)
                      )}
                    >
                      {parseHtmlContent(processHtml(backExtracted.cleanedHtml, "back"))}
                    </div>
                  )}

                  {showDistinctDefinition && card.definition && (
                    <div className="text-sm sm:text-base text-zinc-300 leading-relaxed max-w-xl mx-auto rounded-lg border border-zinc-800 bg-zinc-900/50 px-4 py-2.5 text-left whitespace-pre-wrap select-text">
                      {card.definition}
                    </div>
                  )}

                  {sanitizedSentence && (
                    <div
                      className={cn(
                        "text-muted-foreground max-w-2xl mx-auto select-text [&_rt]:text-[0.52em] [&_rt]:font-normal [&_rt]:text-zinc-400 [&_rt]:select-none",
                        getSentenceFontClass(sentenceCharLen)
                      )}
                      dangerouslySetInnerHTML={{ __html: sanitizedSentence }}
                    />
                  )}

                  {/* Audio replay button always stays in the left pane */}
                  {renderPlayButton("back")}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right Pane: Visual Media Only (Images & Videos) */}
        {hasSplitPane && (
          <div className="flex items-center justify-center min-h-[240px] lg:min-h-0 h-full border-t lg:border-t-0 border-zinc-800/80 overflow-hidden">
            <VisualMediaCarousel
              items={activeVisualMedia}
              resetKey={resetKey}
              keyboardEnabled={!disableMediaShortcuts}
            />
          </div>
        )}
      </div>

      {/* Integrated Bottom Action Footer Bar */}
      {!isFlipped ? (
        <div
          className="shrink-0 grid grid-cols-3 items-center gap-3 px-4 sm:px-6 py-3 border-t border-zinc-800/90 bg-card/80 rounded-b-2xl text-xs text-muted-foreground"
        >
          {/* Left: Status & Source Badges */}
          <div className="flex items-center gap-2 min-w-0">
            <Badge variant="outline" className="capitalize text-xs shrink-0">
              {CARD_STATE_LABELS[card.state] ?? card.state}
            </Badge>
            {card.sourceSlotId && card.sourceSlotId !== "default-supabase" && (
              <Badge
                variant="secondary"
                className="text-[10px] font-mono uppercase tracking-wider shrink-0"
              >
                {card.sourceSlotId}
              </Badge>
            )}
          </div>

          {/* Center: Show Answer Button */}
          <div className="flex justify-center">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onFlip}
              className="px-5 h-9 border-zinc-700 bg-zinc-900/80 hover:bg-zinc-800 text-zinc-100"
            >
              Show Answer
              <span className="ml-2 text-[11px] opacity-60 font-mono">Space</span>
            </Button>
          </div>

          {/* Right: Reveal Hint */}
          <div className="flex justify-end">
            <span className="hidden sm:inline opacity-60 text-right truncate">
              Press Space to reveal
            </span>
          </div>
        </div>
      ) : (
        <div
          className="shrink-0 flex flex-col md:flex-row md:items-center gap-3 px-4 sm:px-6 py-3 border-t border-zinc-800/90 bg-card/80 rounded-b-2xl text-xs text-muted-foreground"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Mobile top row: Tags + Flag; Desktop: Left tags, Center rating, Right flag */}
          <div className="flex items-center justify-between md:justify-start md:w-36 lg:w-44 shrink-0 gap-1.5 flex-wrap">
            <div className="flex items-center gap-1.5 flex-wrap">
              {card.tags.length > 0 &&
                card.tags.slice(0, 3).map((tag) => (
                  <Badge key={tag} variant="secondary" className="text-xs">
                    {tag}
                  </Badge>
                ))}
            </div>
            {/* Mobile-only Flag button */}
            <Button
              variant="ghost"
              size="sm"
              className={cn(
                "h-7 px-2 text-xs md:hidden",
                flagged ? "text-amber-500" : "text-muted-foreground"
              )}
              onClick={(e) => {
                e.stopPropagation();
                handleFlag();
              }}
              type="button"
            >
              <Flag className={cn("h-3.5 w-3.5 mr-1", flagged && "fill-amber-500")} />
              {flagged ? "Flagged" : "Flag"}
            </Button>
          </div>

          {/* Center: Rating Bar or Classic Buttons */}
          <div className="flex-1 flex justify-center min-w-0">
            <div className="w-full max-w-xl">{backFooterCenter}</div>
          </div>

          {/* Desktop Right: Flag button */}
          <div className="hidden md:flex items-center justify-end md:w-36 lg:w-44 shrink-0">
            <Button
              variant="ghost"
              size="sm"
              className={cn(
                "h-8 px-2.5 text-xs",
                flagged ? "text-amber-500" : "text-muted-foreground"
              )}
              onClick={(e) => {
                e.stopPropagation();
                handleFlag();
              }}
              type="button"
            >
              <Flag className={cn("h-3.5 w-3.5 mr-1.5", flagged && "fill-amber-500")} />
              {flagged ? "Flagged" : "Flag"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
