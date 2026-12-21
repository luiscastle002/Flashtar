"use client";

import type { CardType, CustomStorageSlotId } from "@/types";
import {
  bulkCreatePersonalSlotCardsAction,
  getActiveStorageTargetAction,
} from "@/actions/storage-slots";
import {
  createLocalCompanionCard,
  uploadLocalCompanionMedia,
} from "@/lib/storage/providers/local-companion";

export interface ImportableCardPayload {
  front: string;
  back: string;
  card_type?: CardType;
  tags?: string[];
  sentence?: string | null;
  reading?: string | null;
  definition?: string | null;
  audio_url?: string | null;
  image_url?: string | null;
  video_clip_url?: string | null;
}

export const COMPANION_CARDS_CHANGED_EVENT = "flashtar:companion-cards-changed";

function inferMimeType(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".ogg")) return "audio/ogg";
  if (lower.endsWith(".m4a")) return "audio/mp4";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".webm")) return "video/webm";
  return "application/octet-stream";
}

function isAudioFilename(filename: string): boolean {
  return /\.(mp3|wav|ogg|m4a|flac|opus)$/i.test(filename);
}

function isImageFilename(filename: string): boolean {
  return /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(filename);
}

function isVideoFilename(filename: string): boolean {
  return /\.(mp4|webm|mov|mkv)$/i.test(filename);
}

/**
 * Checks the user's active storage slot and, when it is a `local-companion` or
 * `personal-supabase` slot, routes card imports (and any APKG media files) directly
 * to that external backend instead of Main Supabase.
 *
 * Returns `{ handled: false }` when the active slot is `default-supabase` or `r2-s3`,
 * signaling the caller to run the standard Main Supabase import action.
 */
export async function importCardsToActiveSlot({
  targetDeckIds,
  cards,
  mediaFiles,
}: {
  targetDeckIds: string[];
  cards: ImportableCardPayload[];
  mediaFiles?: Record<string, Uint8Array>;
}): Promise<{
  handled: boolean;
  imported: number;
  failed: number;
  error?: string;
}> {
  const target = await getActiveStorageTargetAction();
  if (target.error) {
    return { handled: true, imported: 0, failed: cards.length, error: target.error };
  }

  // 1. Local Companion Server — execute directly from browser via POST /media & POST /decks/{id}/cards
  if (target.activeProvider === "local-companion" && target.companionConfig) {
    const cfg = target.companionConfig;
    const uploadedMediaByName = new Map<string, string>();

    if (mediaFiles) {
      for (const [origName, bytes] of Object.entries(mediaFiles)) {
        const blob = new Blob([bytes as unknown as BlobPart], {
          type: inferMimeType(origName),
        });
        const uploadRes = await uploadLocalCompanionMedia(cfg, blob, origName);
        if (uploadRes.url) {
          uploadedMediaByName.set(origName.toLowerCase(), uploadRes.url);
        }
      }
    }

    let imported = 0;
    let failed = 0;
    let lastError: string | undefined;

    for (const deckId of targetDeckIds) {
      for (const card of cards) {
        let resolvedAudioUrl = card.audio_url ?? null;
        let resolvedImageUrl = card.image_url ?? null;
        let resolvedVideoUrl = card.video_clip_url ?? null;

        // Resolve Anki [sound:filename] or <img src="filename"> references against uploaded local media
        if (uploadedMediaByName.size > 0) {
          const combinedText = `${card.front} ${card.back}`;
          const soundMatches = combinedText.matchAll(/\[sound:([^\]]+)\]/gi);
          for (const m of soundMatches) {
            const name = m[1].trim().toLowerCase();
            const url = uploadedMediaByName.get(name);
            if (url && !resolvedAudioUrl && isAudioFilename(name)) {
              resolvedAudioUrl = url;
            } else if (url && !resolvedVideoUrl && isVideoFilename(name)) {
              resolvedVideoUrl = url;
            }
          }

          const imgMatches = combinedText.matchAll(/<img[^>]+src=["']([^"']+)["']/gi);
          for (const m of imgMatches) {
            const name = m[1].trim().toLowerCase();
            const url = uploadedMediaByName.get(name);
            if (url && !resolvedImageUrl && isImageFilename(name)) {
              resolvedImageUrl = url;
            }
          }
        }

        const res = await createLocalCompanionCard(cfg, deckId, {
          front: card.front,
          back: card.back,
          card_type: card.card_type ?? "basic",
          tags: card.tags ?? [],
          sentence: card.sentence ?? null,
          reading: card.reading ?? null,
          definition: card.definition ?? null,
          audio_url: resolvedAudioUrl,
          image_url: resolvedImageUrl,
          video_clip_url: resolvedVideoUrl,
        });

        if (res.error) {
          failed += 1;
          lastError = res.error;
        } else {
          imported += 1;
        }
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent(COMPANION_CARDS_CHANGED_EVENT, { detail: { deckId } })
        );
      }
    }

    return {
      handled: true,
      imported,
      failed,
      error: imported === 0 ? lastError ?? "Failed to save cards to Local Companion Server." : undefined,
    };
  }

  // 2. Personal Supabase — write directly to user's Personal Supabase server-side
  if (target.activeProvider === "personal-supabase" && target.activeSlot !== "default-supabase") {
    const res = await bulkCreatePersonalSlotCardsAction({
      slotId: target.activeSlot as CustomStorageSlotId,
      targetDeckIds,
      cards,
    });
    return {
      handled: true,
      imported: res.imported,
      failed: res.failed,
      error: res.error,
    };
  }

  // 3. Default Supabase / R2-S3 — let existing Main Supabase import actions run
  return { handled: false, imported: 0, failed: 0 };
}
