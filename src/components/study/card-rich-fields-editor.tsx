"use client";

import { useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Film,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import type { StudyCard } from "@/types";
import type { LocalCompanionClientConfig, RichCardFields } from "@/lib/storage/types";
import {
  resolveCompanionMediaUrl,
  stripCompanionToken,
  uploadLocalCompanionMedia,
} from "@/lib/storage/providers/local-companion";
import { uploadMediaFileToActiveSlot } from "@/lib/storage/upload-media-client";

export interface CardRichFieldsValue {
  reading: string;
  sentence: string;
  definition: string;
  audio_url: string;
  image_url: string;
  video_clip_url: string;
}

export const EMPTY_RICH_FIELDS: CardRichFieldsValue = {
  reading: "",
  sentence: "",
  definition: "",
  audio_url: "",
  image_url: "",
  video_clip_url: "",
};

export function cardToRichFieldsValue(card: StudyCard | null | undefined): CardRichFieldsValue {
  if (!card) return { ...EMPTY_RICH_FIELDS };
  return {
    reading: card.reading ?? "",
    sentence: card.sentence ?? "",
    definition: card.definition ?? "",
    audio_url: card.audio_url ?? "",
    image_url: card.image_url ?? "",
    video_clip_url: card.video_clip_url ?? "",
  };
}

export function hasAnyRichFields(val: CardRichFieldsValue): boolean {
  return Boolean(
    val.reading.trim() ||
      val.sentence.trim() ||
      val.definition.trim() ||
      val.audio_url.trim() ||
      val.image_url.trim() ||
      val.video_clip_url.trim()
  );
}

function normalizePlainText(str: string | null | undefined): string {
  return (str ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Prepares the 6 rich-media fields for persistence:
 * - Converts empty strings to `null`
 * - Strips `?token=` from same-origin Local Companion URLs so tokens aren't baked into SQLite
 * - Keeps `definition` synced when it originally matched `back` and the user edited `back` only
 */
export function buildRichFieldsPatch(
  value: CardRichFieldsValue,
  options: {
    initialBack: string;
    initialDefinition: string | null | undefined;
    nextBack: string;
    companionBaseUrl?: string | null;
  }
): Required<RichCardFields> {
  const cleanUrl = (raw: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (options.companionBaseUrl) {
      return stripCompanionToken(trimmed, options.companionBaseUrl);
    }
    return trimmed;
  };

  let finalDefinition: string | null = value.definition.trim() || null;

  const initBackNorm = normalizePlainText(options.initialBack).toLowerCase();
  const initDefNorm = normalizePlainText(options.initialDefinition).toLowerCase();
  const curDefNorm = normalizePlainText(value.definition).toLowerCase();
  const nextBackPlain = normalizePlainText(options.nextBack);

  // If back & definition started identical, user edited back, and didn't touch definition,
  // update definition to match the edited back so stale text doesn't reappear.
  if (
    initDefNorm &&
    initDefNorm === initBackNorm &&
    curDefNorm === initDefNorm &&
    nextBackPlain.toLowerCase() !== initBackNorm
  ) {
    finalDefinition = nextBackPlain || null;
  }

  return {
    reading: value.reading.trim() || null,
    sentence: value.sentence.trim() || null,
    definition: finalDefinition,
    audio_url: cleanUrl(value.audio_url),
    image_url: cleanUrl(value.image_url),
    video_clip_url: cleanUrl(value.video_clip_url),
  };
}

function pickFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.oncancel = () => resolve(null);
    input.click();
  });
}

interface CardRichFieldsEditorProps {
  value: CardRichFieldsValue;
  onChange: (next: CardRichFieldsValue) => void;
  /** If editing a Local Companion card, media uploads target that card's companion slot directly */
  companionConfig?: LocalCompanionClientConfig | null;
  disabled?: boolean;
  /** Optional card key so auto-expand resets cleanly when switching cards */
  cardKey?: string;
}

export function CardRichFieldsEditor({
  value,
  onChange,
  companionConfig = null,
  disabled = false,
  cardKey,
}: CardRichFieldsEditorProps) {
  const [expanded, setExpanded] = useState(() => hasAnyRichFields(value));
  const [uploadingKind, setUploadingKind] = useState<"audio" | "image" | "video" | null>(null);

  useEffect(() => {
    setExpanded(hasAnyRichFields(value));
    // Re-evaluate only when switching to a different card
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardKey]);

  const populatedCount = [
    value.reading,
    value.sentence,
    value.definition,
    value.audio_url,
    value.image_url,
    value.video_clip_url,
  ].filter((v) => v.trim().length > 0).length;

  function resolvePreviewUrl(rawUrl: string): string {
    if (!rawUrl.trim()) return "";
    if (companionConfig) {
      return (
        resolveCompanionMediaUrl(rawUrl, companionConfig.baseUrl, companionConfig.apiToken) ??
        rawUrl
      );
    }
    return rawUrl;
  }

  async function handleMediaUpload(kind: "audio" | "image" | "video") {
    const accept =
      kind === "audio"
        ? "audio/mpeg,audio/mp3,audio/ogg,audio/wav,audio/webm,audio/mp4,.mp3,.ogg,.wav,.m4a,.opus"
        : kind === "image"
          ? "image/avif,image/webp,image/png,image/jpeg,image/gif,.avif,.webp,.png,.jpg,.jpeg,.gif"
          : "video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov";

    const file = await pickFile(accept);
    if (!file) return;

    setUploadingKind(kind);
    try {
      let uploadedUrl: string | undefined;

      if (companionConfig) {
        const res = await uploadLocalCompanionMedia(companionConfig, file, file.name);
        if (res.error || !res.url) {
          toast.error(res.error ?? "Failed to upload media to Local Companion Server.");
          return;
        }
        uploadedUrl = res.url;
      } else {
        const res = await uploadMediaFileToActiveSlot(file);
        if (res.error || !res.url) {
          toast.error(res.error ?? "Failed to upload media.");
          return;
        }
        uploadedUrl = res.url;
      }

      const fieldKey =
        kind === "audio" ? "audio_url" : kind === "image" ? "image_url" : "video_clip_url";
      onChange({ ...value, [fieldKey]: uploadedUrl });
      toast.success(
        `${kind === "audio" ? "Audio" : kind === "image" ? "Image" : "Video"} uploaded!`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Media upload failed.");
    } finally {
      setUploadingKind(null);
    }
  }

  const audioPreview = resolvePreviewUrl(value.audio_url);
  const imagePreview = resolvePreviewUrl(value.image_url);
  const videoPreview = resolvePreviewUrl(value.video_clip_url);

  return (
    <div className="rounded-lg border border-dashed border-zinc-700/80 bg-zinc-950/40">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs font-medium text-zinc-200 hover:bg-zinc-900/60 transition-colors rounded-lg cursor-pointer"
      >
        <span className="flex items-center gap-2">
          {expanded ? (
            <ChevronDown className="h-4 w-4 text-zinc-400" />
          ) : (
            <ChevronRight className="h-4 w-4 text-zinc-400" />
          )}
          <Sparkles className="h-3.5 w-3.5 text-zinc-300" />
          <span>Immersion &amp; Media Fields</span>
        </span>
        <span className="text-[11px] text-zinc-400">
          {populatedCount > 0 ? `${populatedCount} set` : "Optional"}
        </span>
      </button>

      {expanded && (
        <div className="space-y-4 border-t border-zinc-800/80 px-3.5 py-3.5">
          {/* Reading */}
          <div className="space-y-1.5">
            <Label htmlFor="rich-reading" className="text-xs text-zinc-300">
              Reading (Kana / Furigana)
            </Label>
            <Input
              id="rich-reading"
              value={value.reading}
              onChange={(e) => onChange({ ...value, reading: e.target.value })}
              placeholder="e.g. 渓谷[けいこく]"
              disabled={disabled}
            />
          </div>

          {/* Sentence */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="rich-sentence" className="text-xs text-zinc-300">
                Example Sentence
              </Label>
              <span className="text-[10px] text-zinc-500">
                Supports safe inline HTML (&lt;b&gt;, &lt;span&gt;, &lt;ruby&gt;)
              </span>
            </div>
            <textarea
              id="rich-sentence"
              rows={2}
              value={value.sentence}
              onChange={(e) => onChange({ ...value, sentence: e.target.value })}
              placeholder="Example sentence with optional highlight..."
              disabled={disabled}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 resize-y"
            />
          </div>

          {/* Definition */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="rich-definition" className="text-xs text-zinc-300">
                Definition
              </Label>
              <span className="text-[10px] text-zinc-500">
                Hidden automatically if identical to Back text
              </span>
            </div>
            <textarea
              id="rich-definition"
              rows={2}
              value={value.definition}
              onChange={(e) => onChange({ ...value, definition: e.target.value })}
              placeholder="Detailed meaning or dictionary entry..."
              disabled={disabled}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 resize-y"
            />
          </div>

          {/* Audio */}
          <div className="space-y-2 rounded-md border border-zinc-800/90 bg-zinc-900/30 p-3">
            <div className="flex items-center justify-between gap-2">
              <Label className="flex items-center gap-1.5 text-xs text-zinc-300">
                <Volume2 className="h-3.5 w-3.5" />
                Audio
              </Label>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  onClick={() => handleMediaUpload("audio")}
                  disabled={disabled || uploadingKind !== null}
                >
                  {uploadingKind === "audio" ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5 mr-1" />
                  )}
                  {value.audio_url ? "Replace" : "Upload"}
                </Button>
                {value.audio_url && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                    onClick={() => onChange({ ...value, audio_url: "" })}
                    disabled={disabled}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
            {audioPreview && (
              <audio controls src={audioPreview} className="w-full h-9" preload="metadata" />
            )}
            <Input
              value={value.audio_url}
              onChange={(e) => onChange({ ...value, audio_url: e.target.value })}
              placeholder="Audio URL (or upload above)"
              className="h-8 text-xs font-mono"
              disabled={disabled}
            />
          </div>

          {/* Image */}
          <div className="space-y-2 rounded-md border border-zinc-800/90 bg-zinc-900/30 p-3">
            <div className="flex items-center justify-between gap-2">
              <Label className="flex items-center gap-1.5 text-xs text-zinc-300">
                <ImageIcon className="h-3.5 w-3.5" />
                Scene Image
              </Label>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  onClick={() => handleMediaUpload("image")}
                  disabled={disabled || uploadingKind !== null}
                >
                  {uploadingKind === "image" ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5 mr-1" />
                  )}
                  {value.image_url ? "Replace" : "Upload"}
                </Button>
                {value.image_url && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                    onClick={() => onChange({ ...value, image_url: "" })}
                    disabled={disabled}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
            {imagePreview && (
              <div className="rounded-md border border-zinc-800 bg-black/50 p-1.5 flex justify-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imagePreview}
                  alt="Card scene preview"
                  className="max-h-40 w-auto rounded object-contain"
                />
              </div>
            )}
            <Input
              value={value.image_url}
              onChange={(e) => onChange({ ...value, image_url: e.target.value })}
              placeholder="Image URL (or upload above)"
              className="h-8 text-xs font-mono"
              disabled={disabled}
            />
          </div>

          {/* Video Clip */}
          <div className="space-y-2 rounded-md border border-zinc-800/90 bg-zinc-900/30 p-3">
            <div className="flex items-center justify-between gap-2">
              <Label className="flex items-center gap-1.5 text-xs text-zinc-300">
                <Film className="h-3.5 w-3.5" />
                Video Clip
              </Label>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  onClick={() => handleMediaUpload("video")}
                  disabled={disabled || uploadingKind !== null}
                >
                  {uploadingKind === "video" ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                  ) : (
                    <Upload className="h-3.5 w-3.5 mr-1" />
                  )}
                  {value.video_clip_url ? "Replace" : "Upload"}
                </Button>
                {value.video_clip_url && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                    onClick={() => onChange({ ...value, video_clip_url: "" })}
                    disabled={disabled}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>
            {videoPreview && (
              <video
                controls
                playsInline
                preload="metadata"
                src={videoPreview}
                className="w-full max-h-40 rounded-md border border-zinc-800 bg-black"
              />
            )}
            <Input
              value={value.video_clip_url}
              onChange={(e) => onChange({ ...value, video_clip_url: e.target.value })}
              placeholder="Video clip URL (or upload above)"
              className="h-8 text-xs font-mono"
              disabled={disabled}
            />
          </div>
        </div>
      )}
    </div>
  );
}
