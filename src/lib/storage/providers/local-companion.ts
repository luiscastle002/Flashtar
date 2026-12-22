import type { CustomStorageSlotId, StudyCard } from "@/types";
import {
  EXTERNAL_DB_TIMEOUT_MS,
  type CompanionCardPatchPayload,
  type CompanionCardPayload,
  type LocalCompanionClientConfig,
} from "@/lib/storage/types";

/**
 * Browser-safe HTTP client for the user's Local Companion Server (e.g. http://127.0.0.1:8766).
 *
 * Implements the exact REST contract:
 *  - GET    /health
 *  - GET    /decks/{deck_id}/cards
 *  - POST   /decks/{deck_id}/cards
 *  - PATCH  /cards/{card_id}
 *  - DELETE /cards/{card_id}
 *  - POST   /media (multipart/form-data `file`)
 *  - GET    /media/{filename} (media URLs get `?token=` appended so <audio>/<img>/<video> work)
 */

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, "");
}

function buildAuthHeaders(apiToken: string, extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    ...(extra ?? {}),
  };
  if (apiToken) {
    headers["Authorization"] = `Bearer ${apiToken}`;
  }
  return headers;
}

/**
 * Appends `?token=<apiToken>` to a media URL if it belongs to the Local Companion Server
 * (or is a relative `/media/...` path), so standard `<audio>`, `<img>`, and `<video>` tags
 * can load it directly without needing custom Authorization headers.
 */
export function resolveCompanionMediaUrl(
  rawUrl: string | null | undefined,
  baseUrl: string,
  apiToken: string
): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  const trimmed = rawUrl.trim();
  const normalizedBase = normalizeBaseUrl(baseUrl);

  let fullUrl = trimmed;
  if (trimmed.startsWith("/")) {
    fullUrl = `${normalizedBase}${trimmed}`;
  }

  try {
    const parsed = new URL(fullUrl);
    const baseParsed = new URL(normalizedBase);
    if (
      parsed.origin === baseParsed.origin &&
      apiToken &&
      !parsed.searchParams.has("token")
    ) {
      parsed.searchParams.set("token", apiToken);
    }
    return parsed.toString();
  } catch {
    return fullUrl;
  }
}

/**
 * Strips `?token=...` from a same-origin Local Companion media URL before persisting
 * back via PATCH /cards/{card_id}, so bearer tokens are never baked into SQLite rows.
 */
export function stripCompanionToken(
  rawUrl: string | null | undefined,
  baseUrl: string
): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  const trimmed = rawUrl.trim();
  const normalizedBase = normalizeBaseUrl(baseUrl);

  try {
    const parsed = new URL(trimmed);
    const baseParsed = new URL(normalizedBase);
    if (parsed.origin === baseParsed.origin && parsed.searchParams.has("token")) {
      parsed.searchParams.delete("token");
    }
    return parsed.toString();
  } catch {
    return trimmed;
  }
}

function createTimeoutSignal(timeoutMs: number): AbortSignal {
  if (typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function") {
    return AbortSignal.timeout(timeoutMs);
  }
  const controller = new AbortController();
  setTimeout(() => controller.abort(), timeoutMs);
  return controller.signal;
}

/**
 * Converts a Local Companion card payload into a Flashtar StudyCard tagged with `sourceSlotId`.
 */
export function normalizeCompanionCard(
  raw: CompanionCardPayload,
  slotId: CustomStorageSlotId,
  baseUrl: string,
  apiToken: string
): StudyCard {
  const nowIso = new Date().toISOString();
  return {
    id: raw.id,
    study_deck_id: raw.deck_id,
    user_id: "local-companion",
    front: raw.front ?? "",
    back: raw.back ?? "",
    card_type: raw.card_type ?? "basic",
    media_refs: [],
    sentence: raw.sentence ?? null,
    reading: raw.reading ?? null,
    definition: raw.definition ?? null,
    audio_url: resolveCompanionMediaUrl(raw.audio_url, baseUrl, apiToken),
    image_url: resolveCompanionMediaUrl(raw.image_url, baseUrl, apiToken),
    video_clip_url: resolveCompanionMediaUrl(raw.video_clip_url, baseUrl, apiToken),
    sourceSlotId: slotId,
    source_flashcard_id: null,
    source_deck_id: null,
    import_id: null,
    shared_card_id: null,
    state: raw.state ?? "new",
    due_at: raw.due_at ?? nowIso,
    last_reviewed_at: raw.last_reviewed_at ?? null,
    ease_factor: typeof raw.ease_factor === "number" ? raw.ease_factor : 2.5,
    interval_days: typeof raw.interval_days === "number" ? raw.interval_days : 0,
    repetitions: typeof raw.repetitions === "number" ? raw.repetitions : 0,
    lapse_count: typeof raw.lapse_count === "number" ? raw.lapse_count : 0,
    learning_step_index: typeof raw.learning_step_index === "number" ? raw.learning_step_index : 0,
    fsrs_stability: null,
    fsrs_difficulty: null,
    fsrs_retrievability: null,
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    is_flagged: Boolean(raw.is_flagged),
    position: typeof raw.position === "number" ? raw.position : 0,
    created_at: raw.created_at ?? nowIso,
    updated_at: raw.updated_at ?? nowIso,
  };
}

/**
 * Checks whether a card is currently due for study.
 */
export function isCardDueNow(card: StudyCard, nowMs: number = Date.now()): boolean {
  if (card.state === "suspended" || card.state === "buried") return false;
  if (card.state === "new") return true;
  if (!card.due_at) return true;
  const dueMs = new Date(card.due_at).getTime();
  return Number.isNaN(dueMs) || dueMs <= nowMs;
}

/**
 * GET /health -> 200 { ok: true, version: "..." }
 */
export async function testLocalCompanionHealth(
  baseUrl: string,
  apiToken: string,
  timeoutMs: number = EXTERNAL_DB_TIMEOUT_MS
): Promise<{ ok: boolean; version?: string; error?: string }> {
  const url = `${normalizeBaseUrl(baseUrl)}/health`;
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: buildAuthHeaders(apiToken),
      signal: createTimeoutSignal(timeoutMs),
      cache: "no-store",
    });

    if (!res.ok) {
      return {
        ok: false,
        error:
          res.status === 401 || res.status === 403
            ? "Unauthorized — check your API token."
            : `Companion server returned HTTP ${res.status}.`,
      };
    }

    const data = (await res.json()) as { ok?: boolean; version?: string };
    if (data && data.ok === true) {
      return { ok: true, version: data.version };
    }
    return { ok: false, error: "Unexpected /health response payload." };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error && err.name === "TimeoutError"
          ? "Connection timed out — is the Local Companion Server running?"
          : "Could not reach Local Companion Server.",
    };
  }
}

/**
 * GET /decks/{deck_id}/cards -> 200 { cards: [...] }
 */
export async function fetchLocalCompanionDeckCards(
  config: LocalCompanionClientConfig,
  deckId: string,
  timeoutMs: number = EXTERNAL_DB_TIMEOUT_MS
): Promise<{ cards: StudyCard[]; offline: boolean; error?: string }> {
  const url = `${normalizeBaseUrl(config.baseUrl)}/decks/${encodeURIComponent(deckId)}/cards`;
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: buildAuthHeaders(config.apiToken),
      signal: createTimeoutSignal(timeoutMs),
      cache: "no-store",
    });

    if (!res.ok) {
      return {
        cards: [],
        offline: true,
        error: `HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as { cards?: CompanionCardPayload[] };
    const rawCards = Array.isArray(data?.cards) ? data.cards : [];
    const normalized = rawCards.map((c) =>
      normalizeCompanionCard(c, config.slotId, config.baseUrl, config.apiToken)
    );
    return { cards: normalized, offline: false };
  } catch (err) {
    return {
      cards: [],
      offline: true,
      error: err instanceof Error ? err.message : "Offline",
    };
  }
}

/**
 * POST /decks/{deck_id}/cards -> 201 { card: {...} }
 */
export async function createLocalCompanionCard(
  config: LocalCompanionClientConfig,
  deckId: string,
  payload: Omit<CompanionCardPatchPayload, "state" | "due_at"> & {
    front: string;
    back: string;
  },
  timeoutMs: number = 5000
): Promise<{ card?: StudyCard; error?: string }> {
  const url = `${normalizeBaseUrl(config.baseUrl)}/decks/${encodeURIComponent(deckId)}/cards`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: buildAuthHeaders(config.apiToken, { "Content-Type": "application/json" }),
      body: JSON.stringify(payload),
      signal: createTimeoutSignal(timeoutMs),
    });

    if (!res.ok) {
      return { error: `Companion server returned HTTP ${res.status}` };
    }

    const data = (await res.json()) as { card?: CompanionCardPayload };
    if (!data?.card) {
      return { error: "Companion server returned an empty card response." };
    }

    return {
      card: normalizeCompanionCard(data.card, config.slotId, config.baseUrl, config.apiToken),
    };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to reach Local Companion Server." };
  }
}

/**
 * PATCH /cards/{card_id} -> 200 { card: {...} }
 */
export async function patchLocalCompanionCard(
  config: LocalCompanionClientConfig,
  cardId: string,
  patch: CompanionCardPatchPayload,
  timeoutMs: number = 5000
): Promise<{ card?: StudyCard; error?: string }> {
  const url = `${normalizeBaseUrl(config.baseUrl)}/cards/${encodeURIComponent(cardId)}`;
  try {
    const res = await fetch(url, {
      method: "PATCH",
      headers: buildAuthHeaders(config.apiToken, { "Content-Type": "application/json" }),
      body: JSON.stringify(patch),
      signal: createTimeoutSignal(timeoutMs),
    });

    if (!res.ok) {
      return { error: `Companion server returned HTTP ${res.status}` };
    }

    const data = (await res.json()) as { card?: CompanionCardPayload };
    if (!data?.card) {
      return { error: "Companion server returned an empty card response." };
    }

    return {
      card: normalizeCompanionCard(data.card, config.slotId, config.baseUrl, config.apiToken),
    };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to update card on Local Companion Server." };
  }
}

/**
 * DELETE /cards/{card_id} -> 200 { deleted: true }
 */
export async function deleteLocalCompanionCard(
  config: LocalCompanionClientConfig,
  cardId: string,
  timeoutMs: number = 5000
): Promise<{ deleted: boolean; error?: string }> {
  const url = `${normalizeBaseUrl(config.baseUrl)}/cards/${encodeURIComponent(cardId)}`;
  try {
    const res = await fetch(url, {
      method: "DELETE",
      headers: buildAuthHeaders(config.apiToken),
      signal: createTimeoutSignal(timeoutMs),
    });

    if (!res.ok) {
      return { deleted: false, error: `Companion server returned HTTP ${res.status}` };
    }

    return { deleted: true };
  } catch (err) {
    return {
      deleted: false,
      error: err instanceof Error ? err.message : "Failed to delete card on Local Companion Server.",
    };
  }
}

/**
 * POST /media (multipart/form-data `file`) -> 201 { filename, url }
 */
export async function uploadLocalCompanionMedia(
  config: LocalCompanionClientConfig,
  file: Blob,
  filename: string,
  timeoutMs: number = 15000
): Promise<{ filename?: string; url?: string; error?: string }> {
  const url = `${normalizeBaseUrl(config.baseUrl)}/media`;
  try {
    const formData = new FormData();
    formData.append("file", file, filename);

    const res = await fetch(url, {
      method: "POST",
      headers: buildAuthHeaders(config.apiToken),
      body: formData,
      signal: createTimeoutSignal(timeoutMs),
    });

    if (!res.ok) {
      return { error: `Media upload failed with HTTP ${res.status}` };
    }

    const data = (await res.json()) as { filename?: string; url?: string };
    if (!data?.url) {
      return { error: "Companion server did not return a media URL." };
    }

    return {
      filename: data.filename ?? filename,
      url: resolveCompanionMediaUrl(data.url, config.baseUrl, config.apiToken) ?? data.url,
    };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to upload media to Local Companion Server." };
  }
}
