"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/queries/user";
import { encryptToken } from "@/lib/utils/crypto";
import type {
  CustomStorageSlotId,
  DeckStudySettings,
  StorageProviderType,
  StorageSlotId,
  StorageSlotStatus,
  StudyCard,
} from "@/types";
import type {
  CompanionCardPatchPayload,
  LocalCompanionClientConfig,
  LocalCompanionCredentials,
  LocalCompanionPublicConfig,
  PersonalSupabaseCredentials,
  PersonalSupabasePublicConfig,
  R2S3Credentials,
  R2S3PublicConfig,
  StorageOverviewState,
  StorageSlotCredentials,
  StorageSlotPublicConfig,
  StorageSlotPublicInfo,
} from "@/lib/storage/types";
import {
  getDecryptedSlotById,
  getUserCompanionClientConfigs,
  getUserDecryptedStorageSlots,
  isR2Config,
} from "@/lib/storage/merged-loader";
import {
  createPersonalSupabaseCard,
  deletePersonalSupabaseCard,
  patchPersonalSupabaseCard,
  testPersonalSupabaseConnection,
  uploadPersonalSupabaseMedia,
} from "@/lib/storage/providers/personal-supabase";
import { testR2S3Connection, uploadR2S3Media } from "@/lib/storage/providers/r2-s3";
import { confidenceToRating, scheduleCard } from "@/lib/scheduling/sm2";

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export async function getStorageSlotsAction(): Promise<{
  data?: StorageOverviewState;
  error?: string;
}> {
  const user = await getCurrentUser();
  if (!user) return { error: "Not authenticated" };

  const supabase = await createClient();

  const [profileRes, slotsRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("active_storage_slot")
      .eq("id", user.id)
      .single(),
    supabase
      .from("user_storage_slots")
      .select("id, slot_id, provider, label, public_config, last_status, last_checked_at, encrypted_credentials")
      .eq("user_id", user.id)
      .order("slot_id", { ascending: true }),
  ]);

  const activeSlot =
    (profileRes.data?.active_storage_slot as StorageSlotId | undefined) ?? "default-supabase";

  const slots: StorageSlotPublicInfo[] = (slotsRes.data ?? []).map((row) => ({
    id: row.id,
    slotId: row.slot_id as CustomStorageSlotId,
    provider: row.provider as StorageProviderType,
    label: row.label,
    publicConfig: (row.public_config ?? {}) as StorageSlotPublicConfig,
    lastStatus: (row.last_status as StorageSlotStatus) ?? "unknown",
    lastCheckedAt: row.last_checked_at ?? null,
    hasCredentials: Boolean(row.encrypted_credentials),
  }));

  return { data: { activeSlot, slots } };
}

export async function getClientCompanionConfigsAction(): Promise<{
  configs: LocalCompanionClientConfig[];
  activeSlot: StorageSlotId;
  error?: string;
}> {
  const user = await getCurrentUser();
  if (!user) return { configs: [], activeSlot: "default-supabase", error: "Not authenticated" };

  const [{ activeSlot }, configs] = await Promise.all([
    getUserDecryptedStorageSlots(user.id),
    getUserCompanionClientConfigs(user.id),
  ]);

  return { configs, activeSlot };
}

/**
 * Returns the user's currently active storage target so client-side card creation &
 * import flows know whether to POST to Local Companion in the browser, write to
 * Personal Supabase on the server, or fall back to Main Supabase.
 */
export async function getActiveStorageTargetAction(): Promise<{
  activeSlot: StorageSlotId;
  activeProvider: "default-supabase" | StorageProviderType;
  companionConfig?: LocalCompanionClientConfig;
  error?: string;
}> {
  const user = await getCurrentUser();
  if (!user) {
    return {
      activeSlot: "default-supabase",
      activeProvider: "default-supabase",
      error: "Not authenticated",
    };
  }

  const { activeSlot, slots } = await getUserDecryptedStorageSlots(user.id);
  if (activeSlot === "default-supabase") {
    return { activeSlot, activeProvider: "default-supabase" };
  }

  const activeObj = slots.find((s) => s.slotId === activeSlot);
  if (!activeObj) {
    return { activeSlot: "default-supabase", activeProvider: "default-supabase" };
  }

  if (activeObj.provider === "local-companion") {
    const pub = activeObj.publicConfig as LocalCompanionPublicConfig;
    const creds = activeObj.credentials as LocalCompanionCredentials;
    return {
      activeSlot,
      activeProvider: "local-companion",
      companionConfig: {
        slotId: activeObj.slotId,
        label: activeObj.label,
        baseUrl: pub.baseUrl,
        apiToken: creds.apiToken,
      },
    };
  }

  return {
    activeSlot,
    activeProvider: activeObj.provider,
  };
}

/**
 * Fetches flashcards from a user-owned master deck so they can be imported into
 * an active external storage slot (e.g. Local Companion Server in the browser).
 */
export async function getDeckFlashcardsForImportAction(sourceDeckId: string): Promise<{
  cards?: Array<{
    id: string;
    front: string;
    back: string;
    card_type: "basic" | "cloze" | "mixed";
    sentence: string | null;
    reading: string | null;
    definition: string | null;
    audio_url: string | null;
    image_url: string | null;
    video_clip_url: string | null;
  }>;
  error?: string;
}> {
  const user = await getCurrentUser();
  if (!user) return { error: "Not authenticated" };

  const supabase = await createClient();
  const { data: deck } = await supabase
    .from("decks")
    .select("id")
    .eq("id", sourceDeckId)
    .eq("user_id", user.id)
    .single();

  if (!deck) return { error: "Source deck not found." };

  const { data: flashcards, error } = await supabase
    .from("flashcards")
    .select("id, front, back, card_type, sentence, reading, definition, audio_url, image_url, video_clip_url")
    .eq("deck_id", sourceDeckId)
    .order("position", { ascending: true });

  if (error) return { error: error.message };

  return {
    cards: (flashcards ?? []).map((f) => ({
      id: f.id,
      front: f.front,
      back: f.back,
      card_type: (f.card_type as "basic" | "cloze" | "mixed") ?? "basic",
      sentence: f.sentence ?? null,
      reading: f.reading ?? null,
      definition: f.definition ?? null,
      audio_url: f.audio_url ?? null,
      image_url: f.image_url ?? null,
      video_clip_url: f.video_clip_url ?? null,
    })),
  };
}

export async function bulkCreatePersonalSlotCardsAction({
  slotId,
  targetDeckIds,
  cards,
}: {
  slotId: CustomStorageSlotId;
  targetDeckIds: string[];
  cards: Array<{
    front: string;
    back: string;
    card_type?: "basic" | "cloze" | "mixed";
    tags?: string[];
    sentence?: string | null;
    reading?: string | null;
    definition?: string | null;
    audio_url?: string | null;
    image_url?: string | null;
    video_clip_url?: string | null;
  }>;
}): Promise<{ imported: number; failed: number; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { imported: 0, failed: 0, error: "Not authenticated" };

  const slot = await getDecryptedSlotById(user.id, slotId);
  if (!slot || slot.provider !== "personal-supabase") {
    return { imported: 0, failed: 0, error: "Personal Supabase slot not found." };
  }

  let imported = 0;
  let failed = 0;
  let lastError: string | undefined;

  for (const deckId of targetDeckIds) {
    for (const card of cards) {
      const res = await createPersonalSupabaseCard(
        slotId,
        slot.publicConfig as PersonalSupabasePublicConfig,
        slot.credentials as PersonalSupabaseCredentials,
        user.id,
        deckId,
        card
      );
      if (res.error) {
        failed += 1;
        lastError = res.error;
      } else {
        imported += 1;
      }
    }
    revalidatePath(`/study/${deckId}`);
  }
  revalidatePath("/study");

  return { imported, failed, error: imported === 0 ? lastError : undefined };
}

// ---------------------------------------------------------------------------
// Save / Edit / Delete / Activate Storage Slots
// ---------------------------------------------------------------------------

export interface SaveStorageSlotInput {
  slotId: CustomStorageSlotId;
  provider: StorageProviderType;
  label: string;
  publicConfig: StorageSlotPublicConfig;
  credentials?: Partial<StorageSlotCredentials>;
  lastStatus?: StorageSlotStatus;
}

export async function saveStorageSlotAction(input: SaveStorageSlotInput) {
  const user = await getCurrentUser();
  if (!user) return { error: "Not authenticated" };

  const label = input.label.trim();
  if (!label) return { error: "Connection label is required." };

  const supabase = await createClient();

  // Check if editing an existing slot so blank secret fields can retain saved secrets
  const existingSlot = await getDecryptedSlotById(user.id, input.slotId);
  let finalCredentials: StorageSlotCredentials;

  if (input.provider === "local-companion") {
    const pub = input.publicConfig as LocalCompanionPublicConfig;
    if (!pub.baseUrl?.trim()) return { error: "Base URL is required." };
    const provided = (input.credentials as Partial<LocalCompanionCredentials> | undefined)?.apiToken?.trim();
    const prev =
      existingSlot?.provider === "local-companion"
        ? (existingSlot.credentials as LocalCompanionCredentials).apiToken
        : "";
    const apiToken = provided || prev;
    if (!apiToken) return { error: "API Token is required." };
    finalCredentials = { apiToken };
  } else if (input.provider === "personal-supabase") {
    const pub = input.publicConfig as PersonalSupabasePublicConfig;
    if (!pub.projectUrl?.trim()) return { error: "Project URL is required." };
    const provided = (input.credentials as Partial<PersonalSupabaseCredentials> | undefined)?.anonKey?.trim();
    const prev =
      existingSlot?.provider === "personal-supabase"
        ? (existingSlot.credentials as PersonalSupabaseCredentials).anonKey
        : "";
    const anonKey = provided || prev;
    if (!anonKey) return { error: "Anon / Publishable Key is required." };
    finalCredentials = { anonKey };
  } else {
    const pub = input.publicConfig as R2S3PublicConfig;
    if (!pub.endpointUrl?.trim() || !pub.bucketName?.trim()) {
      return { error: "Endpoint URL and Bucket Name are required." };
    }
    const credsIn = input.credentials as Partial<R2S3Credentials> | undefined;
    const prev =
      existingSlot?.provider === "r2-s3"
        ? (existingSlot.credentials as R2S3Credentials)
        : undefined;
    const accessKeyId = credsIn?.accessKeyId?.trim() || prev?.accessKeyId || "";
    const secretAccessKey = credsIn?.secretAccessKey?.trim() || prev?.secretAccessKey || "";
    if (!accessKeyId || !secretAccessKey) {
      return { error: "Access Key ID and Secret Access Key are required." };
    }
    finalCredentials = { accessKeyId, secretAccessKey };
  }

  let encryptedCredentials: string;
  try {
    encryptedCredentials = encryptToken(JSON.stringify(finalCredentials));
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Failed to encrypt storage credentials.",
    };
  }

  const nowIso = new Date().toISOString();
  const { data, error } = await supabase
    .from("user_storage_slots")
    .upsert(
      {
        user_id: user.id,
        slot_id: input.slotId,
        provider: input.provider,
        label,
        public_config: input.publicConfig,
        encrypted_credentials: encryptedCredentials,
        last_status: input.lastStatus ?? "unknown",
        last_checked_at: input.lastStatus ? nowIso : null,
        updated_at: nowIso,
      },
      { onConflict: "user_id,slot_id" }
    )
    .select("id, slot_id, provider, label, public_config, last_status, last_checked_at")
    .single();

  if (error || !data) {
    return { error: error?.message ?? "Failed to save storage slot." };
  }

  revalidatePath("/settings");
  revalidatePath("/study");
  revalidatePath("/");

  const saved: StorageSlotPublicInfo = {
    id: data.id,
    slotId: data.slot_id as CustomStorageSlotId,
    provider: data.provider as StorageProviderType,
    label: data.label,
    publicConfig: (data.public_config ?? {}) as StorageSlotPublicConfig,
    lastStatus: (data.last_status as StorageSlotStatus) ?? "unknown",
    lastCheckedAt: data.last_checked_at ?? null,
    hasCredentials: true,
  };

  return { data: saved };
}

export async function deleteStorageSlotAction(slotId: CustomStorageSlotId) {
  const user = await getCurrentUser();
  if (!user) return { error: "Not authenticated" };

  const supabase = await createClient();

  const { error } = await supabase
    .from("user_storage_slots")
    .delete()
    .eq("user_id", user.id)
    .eq("slot_id", slotId);

  if (error) return { error: error.message };

  // Reset active slot to default-supabase if the deleted slot was active
  await supabase
    .from("profiles")
    .update({ active_storage_slot: "default-supabase" })
    .eq("id", user.id)
    .eq("active_storage_slot", slotId);

  revalidatePath("/settings");
  revalidatePath("/study");
  revalidatePath("/");

  return { success: true };
}

export async function setActiveStorageSlotAction(slotId: StorageSlotId) {
  const user = await getCurrentUser();
  if (!user) return { error: "Not authenticated" };

  const supabase = await createClient();

  if (slotId !== "default-supabase") {
    const { data: existing } = await supabase
      .from("user_storage_slots")
      .select("id")
      .eq("user_id", user.id)
      .eq("slot_id", slotId)
      .maybeSingle();

    if (!existing) {
      return { error: "Connect this storage slot before activating it." };
    }
  }

  const { error } = await supabase
    .from("profiles")
    .update({ active_storage_slot: slotId })
    .eq("id", user.id);

  if (error) return { error: error.message };

  revalidatePath("/settings");
  revalidatePath("/study");
  revalidatePath("/");

  return { success: true, activeSlot: slotId };
}

export async function updateStorageSlotStatusAction(
  slotId: CustomStorageSlotId,
  status: StorageSlotStatus
) {
  const user = await getCurrentUser();
  if (!user) return { error: "Not authenticated" };

  const supabase = await createClient();
  await supabase
    .from("user_storage_slots")
    .update({
      last_status: status,
      last_checked_at: new Date().toISOString(),
    })
    .eq("user_id", user.id)
    .eq("slot_id", slotId);

  return { success: true };
}

// ---------------------------------------------------------------------------
// Connection Testing (Server-side for Personal Supabase & R2/S3)
// ---------------------------------------------------------------------------

export async function testStorageSlotConnectionAction(input: {
  slotId?: CustomStorageSlotId;
  provider: StorageProviderType;
  publicConfig: StorageSlotPublicConfig;
  credentials?: Partial<StorageSlotCredentials>;
}): Promise<{ ok: boolean; error?: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "Not authenticated" };

  const existingSlot = input.slotId
    ? await getDecryptedSlotById(user.id, input.slotId)
    : null;

  if (input.provider === "personal-supabase") {
    const pub = input.publicConfig as PersonalSupabasePublicConfig;
    const provided = (input.credentials as Partial<PersonalSupabaseCredentials> | undefined)?.anonKey?.trim();
    const prev =
      existingSlot?.provider === "personal-supabase"
        ? (existingSlot.credentials as PersonalSupabaseCredentials).anonKey
        : "";
    const anonKey = provided || prev;
    if (!pub.projectUrl?.trim() || !anonKey) {
      return { ok: false, error: "Project URL and Anon Key are required." };
    }

    const res = await testPersonalSupabaseConnection(pub, { anonKey });
    if (input.slotId && existingSlot) {
      await updateStorageSlotStatusAction(input.slotId, res.ok ? "connected" : "offline");
    }
    return res;
  }

  if (input.provider === "r2-s3") {
    const pub = input.publicConfig as R2S3PublicConfig;
    const credsIn = input.credentials as Partial<R2S3Credentials> | undefined;
    const prev =
      existingSlot?.provider === "r2-s3"
        ? (existingSlot.credentials as R2S3Credentials)
        : undefined;
    const accessKeyId = credsIn?.accessKeyId?.trim() || prev?.accessKeyId || "";
    const secretAccessKey = credsIn?.secretAccessKey?.trim() || prev?.secretAccessKey || "";
    if (!pub.endpointUrl?.trim() || !pub.bucketName?.trim() || !accessKeyId || !secretAccessKey) {
      return { ok: false, error: "Endpoint URL, Bucket Name, Access Key ID, and Secret Access Key are required." };
    }

    const res = await testR2S3Connection(pub, { accessKeyId, secretAccessKey });
    if (input.slotId && existingSlot) {
      await updateStorageSlotStatusAction(input.slotId, res.ok ? "connected" : "offline");
    }
    return res;
  }

  return {
    ok: false,
    error: "Local Companion Server connections must be tested directly from the browser.",
  };
}

// ---------------------------------------------------------------------------
// Active Slot Media Upload (Personal Supabase / R2-S3)
// ---------------------------------------------------------------------------

export async function uploadMediaToActiveSlotAction(formData: FormData): Promise<{
  url?: string;
  useClientCompanion?: boolean;
  companionConfig?: LocalCompanionClientConfig;
  error?: string;
}> {
  const user = await getCurrentUser();
  if (!user) return { error: "Not authenticated" };

  const { activeSlot, slots } = await getUserDecryptedStorageSlots(user.id);

  if (activeSlot === "default-supabase") {
    return {
      error: "MEDIA_REQUIRES_CUSTOM_SLOT",
    };
  }

  const slot = slots.find((s) => s.slotId === activeSlot);
  if (!slot) {
    return { error: "MEDIA_REQUIRES_CUSTOM_SLOT" };
  }

  if (slot.provider === "local-companion") {
    const pub = slot.publicConfig as LocalCompanionPublicConfig;
    const creds = slot.credentials as LocalCompanionCredentials;
    return {
      useClientCompanion: true,
      companionConfig: {
        slotId: slot.slotId,
        label: slot.label,
        baseUrl: pub.baseUrl,
        apiToken: creds.apiToken,
      },
    };
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return { error: "No media file provided." };
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const key = `${user.id}/${Date.now()}-${safeName}`;
  const contentType = file.type || "application/octet-stream";

  if (slot.provider === "personal-supabase") {
    return uploadPersonalSupabaseMedia(
      slot.publicConfig as PersonalSupabasePublicConfig,
      slot.credentials as PersonalSupabaseCredentials,
      key,
      buffer,
      contentType
    );
  }

  if (isR2Config(slot)) {
    return uploadR2S3Media(slot.publicConfig, slot.credentials, key, buffer, contentType);
  }

  return { error: "Unsupported storage provider." };
}

// ---------------------------------------------------------------------------
// Personal Supabase Card Routing (SRS Reviews, Edits, Deletes, Creates)
// ---------------------------------------------------------------------------

export async function submitPersonalSlotReviewAction({
  slotId,
  card,
  deckId,
  confidencePct,
}: {
  slotId: CustomStorageSlotId;
  card: StudyCard;
  deckId: string;
  confidencePct: number;
}) {
  const user = await getCurrentUser();
  if (!user) return { error: "Not authenticated" };

  const slot = await getDecryptedSlotById(user.id, slotId);
  if (!slot || slot.provider !== "personal-supabase") {
    return { error: "Personal Supabase slot not found." };
  }

  const supabase = await createClient();
  const { data: settingsRow } = await supabase
    .from("deck_study_settings")
    .select("*")
    .eq("study_deck_id", deckId)
    .single();

  if (!settingsRow) return { error: "Deck settings not found." };

  const settings = settingsRow as DeckStudySettings;
  const rating = confidenceToRating(confidencePct);
  const result = scheduleCard(card, rating, settings);

  const patch: CompanionCardPatchPayload = {
    state: result.state,
    due_at: result.due_at.toISOString(),
    last_reviewed_at: new Date().toISOString(),
    ease_factor: result.ease_factor,
    interval_days: result.interval_days,
    repetitions: result.repetitions,
    lapse_count: result.lapse_count,
    learning_step_index: result.learning_step_index,
  };

  const res = await patchPersonalSupabaseCard(
    slotId,
    slot.publicConfig as PersonalSupabasePublicConfig,
    slot.credentials as PersonalSupabaseCredentials,
    card.id,
    patch
  );

  if (res.error) return { error: res.error };
  return { data: { rating, result, card: res.card } };
}

export async function patchPersonalSlotCardAction({
  slotId,
  cardId,
  patch,
}: {
  slotId: CustomStorageSlotId;
  cardId: string;
  patch: CompanionCardPatchPayload;
}) {
  const user = await getCurrentUser();
  if (!user) return { error: "Not authenticated" };

  const slot = await getDecryptedSlotById(user.id, slotId);
  if (!slot || slot.provider !== "personal-supabase") {
    return { error: "Personal Supabase slot not found." };
  }

  return patchPersonalSupabaseCard(
    slotId,
    slot.publicConfig as PersonalSupabasePublicConfig,
    slot.credentials as PersonalSupabaseCredentials,
    cardId,
    patch
  );
}

export async function deletePersonalSlotCardAction({
  slotId,
  cardId,
}: {
  slotId: CustomStorageSlotId;
  cardId: string;
}) {
  const user = await getCurrentUser();
  if (!user) return { error: "Not authenticated" };

  const slot = await getDecryptedSlotById(user.id, slotId);
  if (!slot || slot.provider !== "personal-supabase") {
    return { error: "Personal Supabase slot not found." };
  }

  return deletePersonalSupabaseCard(
    slot.publicConfig as PersonalSupabasePublicConfig,
    slot.credentials as PersonalSupabaseCredentials,
    cardId
  );
}

export async function createPersonalSlotCardAction({
  slotId,
  deckId,
  payload,
}: {
  slotId: CustomStorageSlotId;
  deckId: string;
  payload: Omit<CompanionCardPatchPayload, "state" | "due_at"> & {
    front: string;
    back: string;
  };
}) {
  const user = await getCurrentUser();
  if (!user) return { error: "Not authenticated" };

  const slot = await getDecryptedSlotById(user.id, slotId);
  if (!slot || slot.provider !== "personal-supabase") {
    return { error: "Personal Supabase slot not found." };
  }

  return createPersonalSupabaseCard(
    slotId,
    slot.publicConfig as PersonalSupabasePublicConfig,
    slot.credentials as PersonalSupabaseCredentials,
    user.id,
    deckId,
    payload
  );
}
