import { createClient } from "@supabase/supabase-js";
import type { CustomStorageSlotId, StudyCard } from "@/types";
import {
  EXTERNAL_DB_TIMEOUT_MS,
  type CompanionCardPatchPayload,
  type PersonalSupabaseCredentials,
  type PersonalSupabasePublicConfig,
} from "@/lib/storage/types";

/**
 * Server-side provider for a user's Personal Supabase project.
 * Expects a `study_cards` table matching Flashtar's schema (linked by `study_deck_id` or `deck_id`)
 * and a Storage bucket (default `flashtar-media`) for media files.
 */

/**
 * Normalizes a Supabase Project URL down to its root origin (e.g. stripping accidental
 * `/rest/v1/` or trailing slashes copied from Supabase's Data API page).
 */
export function normalizeSupabaseProjectUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  try {
    return new URL(trimmed).origin;
  } catch {
    return trimmed.replace(/\/+$/, "");
  }
}

function createPersonalSupabaseClient(
  config: PersonalSupabasePublicConfig,
  credentials: PersonalSupabaseCredentials,
  timeoutMs: number = EXTERNAL_DB_TIMEOUT_MS
) {
  const baseUrl = normalizeSupabaseProjectUrl(config.projectUrl);
  const key = credentials.anonKey.trim();
  const isNewOpaqueKey = key.startsWith("sb_");

  return createClient(baseUrl, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: {
      fetch: (input, init) => {
        const signal =
          typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
            ? AbortSignal.timeout(timeoutMs)
            : init?.signal;

        // Supabase's new sb_publishable_ / sb_secret_ keys are opaque (not JWTs).
        // Older @supabase/supabase-js versions send them in `Authorization: Bearer`,
        // which PostgREST rejects as an invalid JWT. Strip Authorization and keep `apikey`.
        if (isNewOpaqueKey && init?.headers) {
          const headers = new Headers(init.headers);
          const authVal = headers.get("authorization") || "";
          if (authVal.includes(key)) {
            headers.delete("authorization");
          }
          headers.set("apikey", key);
          return fetch(input, { ...init, headers, signal });
        }

        return fetch(input, { ...init, signal });
      },
    },
  });
}

function normalizePersonalCard(
  row: Record<string, unknown>,
  slotId: CustomStorageSlotId,
  fallbackDeckId: string
): StudyCard {
  const nowIso = new Date().toISOString();
  return {
    id: String(row.id),
    study_deck_id: String(row.study_deck_id ?? row.deck_id ?? fallbackDeckId),
    user_id: String(row.user_id ?? "personal-supabase"),
    front: String(row.front ?? ""),
    back: String(row.back ?? ""),
    card_type: (row.card_type as StudyCard["card_type"]) ?? "basic",
    media_refs: Array.isArray(row.media_refs) ? (row.media_refs as string[]) : [],
    sentence: (row.sentence as string | null | undefined) ?? null,
    reading: (row.reading as string | null | undefined) ?? null,
    definition: (row.definition as string | null | undefined) ?? null,
    audio_url: (row.audio_url as string | null | undefined) ?? null,
    image_url: (row.image_url as string | null | undefined) ?? null,
    video_clip_url: (row.video_clip_url as string | null | undefined) ?? null,
    sourceSlotId: slotId,
    source_flashcard_id: (row.source_flashcard_id as string | null | undefined) ?? null,
    source_deck_id: (row.source_deck_id as string | null | undefined) ?? null,
    import_id: (row.import_id as string | null | undefined) ?? null,
    shared_card_id: (row.shared_card_id as string | null | undefined) ?? null,
    state: (row.state as StudyCard["state"]) ?? "new",
    due_at: String(row.due_at ?? nowIso),
    last_reviewed_at: (row.last_reviewed_at as string | null | undefined) ?? null,
    ease_factor: typeof row.ease_factor === "number" ? row.ease_factor : 2.5,
    interval_days: typeof row.interval_days === "number" ? row.interval_days : 0,
    repetitions: typeof row.repetitions === "number" ? row.repetitions : 0,
    lapse_count: typeof row.lapse_count === "number" ? row.lapse_count : 0,
    learning_step_index:
      typeof row.learning_step_index === "number" ? row.learning_step_index : 0,
    fsrs_stability: (row.fsrs_stability as number | null | undefined) ?? null,
    fsrs_difficulty: (row.fsrs_difficulty as number | null | undefined) ?? null,
    fsrs_retrievability: (row.fsrs_retrievability as number | null | undefined) ?? null,
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
    is_flagged: Boolean(row.is_flagged),
    position: typeof row.position === "number" ? row.position : 0,
    created_at: String(row.created_at ?? nowIso),
    updated_at: String(row.updated_at ?? nowIso),
  };
}

export async function testPersonalSupabaseConnection(
  config: PersonalSupabasePublicConfig,
  credentials: PersonalSupabaseCredentials
): Promise<{ ok: boolean; error?: string }> {
  try {
    const client = createPersonalSupabaseClient(config, credentials, 5000);
    // Use GET (not HEAD) so PostgREST returns full JSON error details if anything fails
    const { error: dbError, status } = await client
      .from("study_cards")
      .select("id")
      .limit(1);

    if (dbError) {
      const detail =
        dbError.message ||
        dbError.code ||
        dbError.details ||
        `HTTP ${status}`;
      const hint = dbError.hint ? ` (${dbError.hint})` : "";
      return {
        ok: false,
        error: `Could not query study_cards table: ${detail}${hint}`,
      };
    }

    // Validate storage bucket reachability
    const bucket = (config.bucketName || "flashtar-media").trim();
    const { error: storageError } = await client.storage.from(bucket).list("", { limit: 1 });
    if (storageError) {
      return {
        ok: false,
        error: `Connected to DB, but storage bucket "${bucket}" failed: ${storageError.message}`,
      };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to connect to Personal Supabase.",
    };
  }
}

export async function fetchPersonalSupabaseDeckCards(
  slotId: CustomStorageSlotId,
  config: PersonalSupabasePublicConfig,
  credentials: PersonalSupabaseCredentials,
  deckId: string
): Promise<{ cards: StudyCard[]; offline: boolean; error?: string }> {
  try {
    const client = createPersonalSupabaseClient(config, credentials, EXTERNAL_DB_TIMEOUT_MS);
    const { data, error } = await client
      .from("study_cards")
      .select("*")
      .eq("study_deck_id", deckId)
      .order("position", { ascending: true });

    if (error) {
      return { cards: [], offline: true, error: error.message };
    }

    const cards = (data ?? []).map((row) =>
      normalizePersonalCard(row as Record<string, unknown>, slotId, deckId)
    );
    return { cards, offline: false };
  } catch (err) {
    return {
      cards: [],
      offline: true,
      error: err instanceof Error ? err.message : "Personal Supabase unreachable",
    };
  }
}

export async function createPersonalSupabaseCard(
  slotId: CustomStorageSlotId,
  config: PersonalSupabasePublicConfig,
  credentials: PersonalSupabaseCredentials,
  userId: string,
  deckId: string,
  payload: Omit<CompanionCardPatchPayload, "state" | "due_at"> & {
    front: string;
    back: string;
  }
): Promise<{ card?: StudyCard; error?: string }> {
  try {
    const client = createPersonalSupabaseClient(config, credentials, 5000);
    const { data, error } = await client
      .from("study_cards")
      .insert({
        study_deck_id: deckId,
        user_id: userId,
        front: payload.front,
        back: payload.back,
        card_type: payload.card_type ?? "basic",
        sentence: payload.sentence ?? null,
        reading: payload.reading ?? null,
        definition: payload.definition ?? null,
        audio_url: payload.audio_url ?? null,
        image_url: payload.image_url ?? null,
        video_clip_url: payload.video_clip_url ?? null,
        tags: payload.tags ?? [],
        is_flagged: payload.is_flagged ?? false,
      })
      .select("*")
      .single();

    if (error || !data) {
      return { error: error?.message ?? "Failed to insert card in Personal Supabase" };
    }

    return {
      card: normalizePersonalCard(data as Record<string, unknown>, slotId, deckId),
    };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Failed to insert card in Personal Supabase",
    };
  }
}

export async function patchPersonalSupabaseCard(
  slotId: CustomStorageSlotId,
  config: PersonalSupabasePublicConfig,
  credentials: PersonalSupabaseCredentials,
  cardId: string,
  patch: CompanionCardPatchPayload
): Promise<{ card?: StudyCard; error?: string }> {
  try {
    const client = createPersonalSupabaseClient(config, credentials, 5000);
    const { data, error } = await client
      .from("study_cards")
      .update({
        ...patch,
        updated_at: new Date().toISOString(),
      })
      .eq("id", cardId)
      .select("*")
      .single();

    if (error || !data) {
      return { error: error?.message ?? "Failed to update card in Personal Supabase" };
    }

    return {
      card: normalizePersonalCard(
        data as Record<string, unknown>,
        slotId,
        String((data as Record<string, unknown>).study_deck_id ?? "")
      ),
    };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Failed to update card in Personal Supabase",
    };
  }
}

export async function deletePersonalSupabaseCard(
  config: PersonalSupabasePublicConfig,
  credentials: PersonalSupabaseCredentials,
  cardId: string
): Promise<{ deleted: boolean; error?: string }> {
  try {
    const client = createPersonalSupabaseClient(config, credentials, 5000);
    const { error } = await client.from("study_cards").delete().eq("id", cardId);
    if (error) return { deleted: false, error: error.message };
    return { deleted: true };
  } catch (err) {
    return {
      deleted: false,
      error: err instanceof Error ? err.message : "Failed to delete card in Personal Supabase",
    };
  }
}

export async function uploadPersonalSupabaseMedia(
  config: PersonalSupabasePublicConfig,
  credentials: PersonalSupabaseCredentials,
  path: string,
  buffer: Buffer,
  contentType: string
): Promise<{ url?: string; error?: string }> {
  try {
    const client = createPersonalSupabaseClient(config, credentials, 15000);
    const bucket = (config.bucketName || "flashtar-media").trim();

    const { error: uploadError } = await client.storage.from(bucket).upload(path, buffer, {
      contentType,
      upsert: true,
    });

    if (uploadError) {
      return { error: uploadError.message };
    }

    const { data } = client.storage.from(bucket).getPublicUrl(path);
    return { url: data.publicUrl };
  } catch (err) {
    return {
      error: err instanceof Error ? err.message : "Failed to upload media to Personal Supabase",
    };
  }
}
