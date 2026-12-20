"use server";

import { createClient } from "@/lib/supabase/server";
import { getTtsProvider, generateAudioHash, type TtsOptions } from "@/lib/tts/tts";
import { getCurrentUser } from "@/lib/queries/user";
import type { CardAudio } from "@/types";
import * as cheerio from "cheerio";
import type { SupabaseClient } from "@supabase/supabase-js";
import { preprocessTextForAudio } from "@/lib/tts/preprocessor";
import { getUserDecryptedStorageSlots, isR2Config } from "@/lib/storage/merged-loader";
import { uploadPersonalSupabaseMedia } from "@/lib/storage/providers/personal-supabase";
import { uploadR2S3Media } from "@/lib/storage/providers/r2-s3";
import type {
  LocalCompanionClientConfig,
  LocalCompanionCredentials,
  LocalCompanionPublicConfig,
  PersonalSupabaseCredentials,
  PersonalSupabasePublicConfig,
} from "@/lib/storage/types";

export interface GenerateCardAudioParams {
  flashcardId: string;
  side: "front" | "back";
  text: string;
  providerId: string; // "openai" only
  voiceId: string;
  language: string;
  options?: TtsOptions;
  sourceSide?: "front" | "back" | "custom";
}

async function appendAudioSpanToCardHtml(
  supabase: SupabaseClient,
  flashcardId: string,
  side: "front" | "back",
  cardAudioId: string
) {
  const { data: card } = await supabase
    .from("flashcards")
    .select("front, back")
    .eq("id", flashcardId)
    .single();

  if (card) {
    const targetHtml = side === "front" ? card.front : card.back;

    if (targetHtml.includes(`data-audio-id="${cardAudioId}"`)) {
      return;
    }

    const newSpan = `<span data-type="audio" data-audio-id="${cardAudioId}"></span>`;

    let updatedHtml = targetHtml;
    if (targetHtml.endsWith("</p>")) {
      updatedHtml = targetHtml.replace(/<\/p>$/, `${newSpan}</p>`);
    } else {
      updatedHtml = `${targetHtml}${newSpan}`;
    }

    await supabase
      .from("flashcards")
      .update({ [side]: updatedHtml })
      .eq("id", flashcardId);

    await supabase
      .from("study_cards")
      .update({ [side]: updatedHtml })
      .eq("source_flashcard_id", flashcardId);
  }
}

/**
 * Generates AI TTS speech for a flashcard side and stores it in the user's active custom storage slot.
 * If the user's active slot is `default-supabase` (text-only), returns `MEDIA_REQUIRES_CUSTOM_SLOT`.
 */
export async function generateCardAudioAction({
  flashcardId,
  side,
  text,
  providerId,
  voiceId,
  language,
  options,
  sourceSide,
}: GenerateCardAudioParams): Promise<{
  success?: boolean;
  cached?: boolean;
  audioFileId?: string;
  audioUrl?: string;
  reason?: string;
  error?: string;
  pendingLocalUpload?: {
    filename: string;
    audioHash: string;
    audioBase64: string;
    durationSeconds: number;
    fileSize: number;
    voiceId: string;
    language: string;
    companionConfig: LocalCompanionClientConfig;
  };
}> {
  const user = await getCurrentUser();
  if (!user) return { error: "errors.auth.not_authenticated" };

  void providerId;

  const cleanText = await preprocessTextForAudio(text, language);
  if (!cleanText) return { success: false, reason: "Text is empty" };

  const effectiveProviderId = "openai";
  const supabase = await createClient();

  // 1. Check active storage slot — Default Supabase is text-only (no media storage)
  const { activeSlot, slots } = await getUserDecryptedStorageSlots(user.id);
  if (activeSlot === "default-supabase") {
    return {
      error: "MEDIA_REQUIRES_CUSTOM_SLOT",
    };
  }

  const targetSlot = slots.find((s) => s.slotId === activeSlot);
  if (!targetSlot) {
    return {
      error: "MEDIA_REQUIRES_CUSTOM_SLOT",
    };
  }

  // 2. Content-Addressable Storage (CAS) hash check
  const audioHash = generateAudioHash(cleanText, effectiveProviderId, voiceId, language, options);

  const { data: existingFile } = await supabase
    .from("audio_files")
    .select("id, file_id, provider")
    .eq("user_id", user.id)
    .eq("audio_hash", audioHash)
    .eq("provider", "url")
    .maybeSingle();

  if (existingFile) {
    const { data: newCardAudio, error: refError } = await supabase
      .from("card_audios")
      .insert({
        flashcard_id: flashcardId,
        side,
        audio_file_id: existingFile.id,
        original_filename: `${audioHash}.mp3`,
        normalized_filename: `${audioHash}.mp3`,
        source_type: sourceSide || side,
      })
      .select("id")
      .single();

    if (refError || !newCardAudio) {
      return { error: refError?.message || "Failed to create card audio reference" };
    }

    await appendAudioSpanToCardHtml(supabase, flashcardId, side, newCardAudio.id);
    return { success: true, cached: true, audioFileId: existingFile.id, audioUrl: existingFile.file_id };
  }

  // 3. Generate TTS Audio
  let audioBuffer: Buffer;
  let durationSeconds = 0;
  let fileSize = 0;

  try {
    const tts = getTtsProvider(effectiveProviderId);
    const ttsRes = await tts.generateAudio(cleanText, voiceId, language, options);
    audioBuffer = ttsRes.audioBuffer;
    fileSize = audioBuffer.length;
    durationSeconds = parseFloat((fileSize / 4000).toFixed(2));
  } catch (ttsErr: unknown) {
    return {
      error: `TTS Generation failed: ${ttsErr instanceof Error ? ttsErr.message : String(ttsErr)}`,
    };
  }

  const filename = `${audioHash}.mp3`;

  // 4. Local Companion Server must receive the upload from the browser
  if (targetSlot.provider === "local-companion") {
    const pub = targetSlot.publicConfig as LocalCompanionPublicConfig;
    const creds = targetSlot.credentials as LocalCompanionCredentials;
    return {
      success: true,
      pendingLocalUpload: {
        filename,
        audioHash,
        audioBase64: audioBuffer.toString("base64"),
        durationSeconds,
        fileSize,
        voiceId,
        language,
        companionConfig: {
          slotId: targetSlot.slotId,
          label: targetSlot.label,
          baseUrl: pub.baseUrl,
          apiToken: creds.apiToken,
        },
      },
    };
  }

  // 5. Upload server-side to Personal Supabase Storage or Cloudflare R2 / S3
  const storageKey = `${user.id}/tts/${filename}`;
  let uploadedUrl: string | undefined;

  if (targetSlot.provider === "personal-supabase") {
    const uploadRes = await uploadPersonalSupabaseMedia(
      targetSlot.publicConfig as PersonalSupabasePublicConfig,
      targetSlot.credentials as PersonalSupabaseCredentials,
      storageKey,
      audioBuffer,
      "audio/mpeg"
    );
    if (uploadRes.error || !uploadRes.url) {
      return { error: `Personal Supabase upload failed: ${uploadRes.error || "Unknown error"}` };
    }
    uploadedUrl = uploadRes.url;
  } else if (isR2Config(targetSlot)) {
    const uploadRes = await uploadR2S3Media(
      targetSlot.publicConfig,
      targetSlot.credentials,
      storageKey,
      audioBuffer,
      "audio/mpeg"
    );
    if (uploadRes.error || !uploadRes.url) {
      return { error: `R2/S3 upload failed: ${uploadRes.error || "Unknown error"}` };
    }
    uploadedUrl = uploadRes.url;
  } else {
    return { error: "Unsupported active storage provider." };
  }

  return registerCardAudioUrlAction({
    flashcardId,
    side,
    audioUrl: uploadedUrl,
    audioHash,
    filename,
    voiceId,
    language,
    fileSize,
    durationSeconds,
    sourceSide,
  });
}

/**
 * Registers an uploaded audio URL (from Personal Supabase, R2/S3, or Local Companion)
 * in `audio_files` + `card_audios` and updates `flashcards.audio_url` / `study_cards.audio_url`.
 */
export async function registerCardAudioUrlAction({
  flashcardId,
  side,
  audioUrl,
  audioHash,
  filename,
  voiceId = "openai",
  language = "en",
  fileSize,
  durationSeconds,
  sourceSide,
}: {
  flashcardId: string;
  side: "front" | "back";
  audioUrl: string;
  audioHash: string;
  filename: string;
  voiceId?: string;
  language?: string;
  fileSize?: number;
  durationSeconds?: number;
  sourceSide?: "front" | "back" | "custom";
}) {
  const user = await getCurrentUser();
  if (!user) return { error: "errors.auth.not_authenticated" };

  const supabase = await createClient();

  const { data: newFile, error: fileSaveError } = await supabase
    .from("audio_files")
    .upsert(
      {
        user_id: user.id,
        audio_hash: audioHash,
        provider: "url",
        file_id: audioUrl,
        voice_id: voiceId,
        language,
        file_size: fileSize ?? null,
        duration_seconds: durationSeconds ?? null,
      },
      { onConflict: "user_id,audio_hash" }
    )
    .select("id")
    .single();

  if (fileSaveError || !newFile) {
    return { error: `Failed to save audio file metadata: ${fileSaveError?.message}` };
  }

  const { data: newCardAudio, error: refError } = await supabase
    .from("card_audios")
    .insert({
      flashcard_id: flashcardId,
      side,
      audio_file_id: newFile.id,
      original_filename: filename,
      normalized_filename: filename.trim().toLowerCase().normalize("NFC"),
      source_type: sourceSide || side,
    })
    .select(`
      id,
      side,
      original_filename,
      normalized_filename,
      audio_files (
        file_id,
        provider,
        voice_id,
        language,
        duration_seconds
      )
    `)
    .single();

  if (refError || !newCardAudio) {
    return { error: `Failed to create card audio reference: ${refError?.message || "Unknown error"}` };
  }

  await appendAudioSpanToCardHtml(supabase, flashcardId, side, newCardAudio.id);

  // Also set the direct audio_url column for fast playback
  await supabase.from("flashcards").update({ audio_url: audioUrl }).eq("id", flashcardId);
  await supabase
    .from("study_cards")
    .update({ audio_url: audioUrl })
    .eq("source_flashcard_id", flashcardId);

  return {
    success: true,
    cached: false,
    audioFileId: newFile.id,
    audioUrl,
    audioRef: newCardAudio as unknown as CardAudio,
  };
}

/**
 * Unmaps an audio reference from a flashcard side.
 */
export async function unmapCardAudioAction(cardAudioId: string) {
  const user = await getCurrentUser();
  if (!user) return { error: "errors.auth.not_authenticated" };

  const supabase = await createClient();

  const { data: audioRef, error: fetchError } = await supabase
    .from("card_audios")
    .select(`
      id,
      flashcard_id,
      flashcards (
        deck_id,
        decks (
          user_id
        )
      )
    `)
    .eq("id", cardAudioId)
    .single();

  if (fetchError || !audioRef) {
    return { error: "errors.audio.ref_not_found" };
  }

  const flashcards = audioRef.flashcards as unknown as {
    deck_id: string;
    decks: {
      user_id: string;
    } | null;
  } | null;
  const ownerId = flashcards?.decks?.user_id;
  if (ownerId !== user.id) {
    return { error: "errors.auth.unauthorized" };
  }

  const { error: deleteError } = await supabase
    .from("card_audios")
    .delete()
    .eq("id", cardAudioId);

  if (deleteError) {
    return { error: deleteError.message };
  }

  return { success: true };
}

function extractAudioIdsFromHtml(html: string): string[] {
  if (!html) return [];
  const $ = cheerio.load(html);
  const ids: string[] = [];
  $('span[data-type="audio"]').each((_, elem) => {
    const id = $(elem).attr("data-audio-id");
    if (id) {
      ids.push(id);
    }
  });
  return ids;
}

export async function cleanOrphanedCardAudios(
  supabase: SupabaseClient,
  flashcardId: string,
  frontHtml: string,
  backHtml: string,
  deletedAudioIds?: string[]
) {
  if (deletedAudioIds && deletedAudioIds.length > 0) {
    await supabase
      .from("card_audios")
      .delete()
      .eq("flashcard_id", flashcardId)
      .in("id", deletedAudioIds);
  }

  const frontIds = extractAudioIdsFromHtml(frontHtml);
  const backIds = extractAudioIdsFromHtml(backHtml);
  const referencedIds = [...frontIds, ...backIds];

  if (referencedIds.length > 0) {
    await supabase
      .from("card_audios")
      .delete()
      .eq("flashcard_id", flashcardId)
      .not("id", "in", `(${referencedIds.join(",")})`);
  } else {
    await supabase
      .from("card_audios")
      .delete()
      .eq("flashcard_id", flashcardId);
  }

  if (frontIds.length > 0) {
    await supabase
      .from("card_audios")
      .update({ side: "front" })
      .eq("flashcard_id", flashcardId)
      .in("id", frontIds);
  }
  if (backIds.length > 0) {
    await supabase
      .from("card_audios")
      .update({ side: "back" })
      .eq("flashcard_id", flashcardId)
      .in("id", backIds);
  }
}
