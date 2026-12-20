"use client";

import { uploadMediaToActiveSlotAction } from "@/actions/storage-slots";
import { uploadLocalCompanionMedia } from "@/lib/storage/providers/local-companion";

export const MEDIA_REQUIRES_CUSTOM_SLOT_MESSAGE =
  "Default Supabase is text-only. Connect and activate a custom database slot in Settings to store media.";

/**
 * Uploads a media file to the user's active custom storage slot.
 * - If `default-supabase` is active, returns a clear error message.
 * - If `local-companion` is active, uploads directly from the browser via POST /media.
 * - If `personal-supabase` or `r2-s3` is active, uploads server-side via Server Action.
 */
export async function uploadMediaFileToActiveSlot(
  file: File
): Promise<{ url?: string; error?: string; requiresCustomSlot?: boolean }> {
  const formData = new FormData();
  formData.append("file", file);

  const res = await uploadMediaToActiveSlotAction(formData);

  if (res.error === "MEDIA_REQUIRES_CUSTOM_SLOT") {
    return {
      error: MEDIA_REQUIRES_CUSTOM_SLOT_MESSAGE,
      requiresCustomSlot: true,
    };
  }

  if (res.error) {
    return { error: res.error };
  }

  if (res.useClientCompanion && res.companionConfig) {
    const localRes = await uploadLocalCompanionMedia(
      res.companionConfig,
      file,
      file.name
    );
    if (localRes.error || !localRes.url) {
      return { error: localRes.error ?? "Local Companion media upload failed." };
    }
    return { url: localRes.url };
  }

  if (res.url) {
    return { url: res.url };
  }

  return { error: "Media upload failed." };
}

/**
 * Opens a native file picker for audio files and resolves with the selected File (or null).
 */
export function pickAudioFileFromDevice(): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "audio/mpeg,audio/mp3,audio/wav,audio/ogg,audio/webm,audio/mp4,.mp3,.wav,.ogg,.m4a";
    input.onchange = () => {
      resolve(input.files?.[0] ?? null);
    };
    input.oncancel = () => resolve(null);
    input.click();
  });
}
