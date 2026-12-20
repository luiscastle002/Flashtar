import { createClient } from "@/lib/supabase/server";
import { decryptToken } from "@/lib/utils/crypto";
import type {
  CustomStorageSlotId,
  StorageProviderType,
  StorageSlotId,
  StudyCard,
} from "@/types";
import type {
  LocalCompanionClientConfig,
  LocalCompanionCredentials,
  LocalCompanionPublicConfig,
  OfflineSlotNotice,
  PersonalSupabaseCredentials,
  PersonalSupabasePublicConfig,
  R2S3Credentials,
  R2S3PublicConfig,
  StorageSlotCredentials,
  StorageSlotPublicConfig,
} from "@/lib/storage/types";
import { fetchPersonalSupabaseDeckCards } from "@/lib/storage/providers/personal-supabase";
import { isCardDueNow } from "@/lib/storage/providers/local-companion";

export interface DecryptedStorageSlotRow {
  id: string;
  slotId: CustomStorageSlotId;
  provider: StorageProviderType;
  label: string;
  publicConfig: StorageSlotPublicConfig;
  credentials: StorageSlotCredentials;
}

/**
 * Loads all custom storage slots for a user with decrypted credentials (SERVER-ONLY).
 * Never pass the returned object directly to Client Components!
 */
export async function getUserDecryptedStorageSlots(
  userId: string
): Promise<{ activeSlot: StorageSlotId; slots: DecryptedStorageSlotRow[] }> {
  const supabase = await createClient();

  const [profileRes, slotsRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("active_storage_slot")
      .eq("id", userId)
      .single(),
    supabase
      .from("user_storage_slots")
      .select("id, slot_id, provider, label, public_config, encrypted_credentials")
      .eq("user_id", userId)
      .order("slot_id", { ascending: true }),
  ]);

  const activeSlot =
    (profileRes.data?.active_storage_slot as StorageSlotId | undefined) ?? "default-supabase";

  const slots: DecryptedStorageSlotRow[] = [];
  for (const row of slotsRes.data ?? []) {
    try {
      const decryptedJson = decryptToken(row.encrypted_credentials);
      const credentials = JSON.parse(decryptedJson) as StorageSlotCredentials;
      slots.push({
        id: row.id,
        slotId: row.slot_id as CustomStorageSlotId,
        provider: row.provider as StorageProviderType,
        label: row.label,
        publicConfig: (row.public_config ?? {}) as StorageSlotPublicConfig,
        credentials,
      });
    } catch (err) {
      console.error(`[Storage] Failed to decrypt slot ${row.slot_id}:`, err);
    }
  }

  return { activeSlot, slots };
}

/**
 * Extracts browser-safe `local-companion` configs for the authenticated user.
 */
export async function getUserCompanionClientConfigs(
  userId: string
): Promise<LocalCompanionClientConfig[]> {
  const { slots } = await getUserDecryptedStorageSlots(userId);
  return slots
    .filter((s) => s.provider === "local-companion")
    .map((s) => {
      const pub = s.publicConfig as LocalCompanionPublicConfig;
      const creds = s.credentials as LocalCompanionCredentials;
      return {
        slotId: s.slotId,
        label: s.label,
        baseUrl: pub.baseUrl,
        apiToken: creds.apiToken,
      };
    });
}

/**
 * Loads cards from all connected `personal-supabase` slots for a given deck,
 * catching offline/timeout errors gracefully without blocking Main Supabase cards.
 */
export async function loadPersonalSupabaseDeckCards(
  userId: string,
  deckId: string
): Promise<{ cards: StudyCard[]; offlineNotices: OfflineSlotNotice[] }> {
  const { slots } = await getUserDecryptedStorageSlots(userId);
  const personalSlots = slots.filter((s) => s.provider === "personal-supabase");

  if (personalSlots.length === 0) {
    return { cards: [], offlineNotices: [] };
  }

  const results = await Promise.all(
    personalSlots.map(async (slot) => {
      const res = await fetchPersonalSupabaseDeckCards(
        slot.slotId,
        slot.publicConfig as PersonalSupabasePublicConfig,
        slot.credentials as PersonalSupabaseCredentials,
        deckId
      );
      return { slot, res };
    })
  );

  const cards: StudyCard[] = [];
  const offlineNotices: OfflineSlotNotice[] = [];

  for (const { slot, res } of results) {
    if (res.offline) {
      offlineNotices.push({
        slotId: slot.slotId,
        label: slot.label,
        provider: slot.provider,
        reason: res.error,
      });
    } else {
      cards.push(...res.cards);
    }
  }

  return { cards, offlineNotices };
}

/**
 * Computes extra due & total card counts from connected `personal-supabase` slots
 * across a list of deck IDs (for the Study Decks overview page).
 */
export async function loadPersonalSupabaseDueCountsByDeck(
  userId: string,
  deckIds: string[]
): Promise<{
  extraDueByDeck: Record<string, number>;
  extraTotalByDeck: Record<string, number>;
  offlineNotices: OfflineSlotNotice[];
}> {
  const extraDueByDeck: Record<string, number> = {};
  const extraTotalByDeck: Record<string, number> = {};
  const offlineNotices: OfflineSlotNotice[] = [];

  if (deckIds.length === 0) {
    return { extraDueByDeck, extraTotalByDeck, offlineNotices };
  }

  const { slots } = await getUserDecryptedStorageSlots(userId);
  const personalSlots = slots.filter((s) => s.provider === "personal-supabase");

  if (personalSlots.length === 0) {
    return { extraDueByDeck, extraTotalByDeck, offlineNotices };
  }

  const nowMs = Date.now();

  for (const slot of personalSlots) {
    let slotOffline = false;
    let slotError: string | undefined;

    await Promise.all(
      deckIds.map(async (deckId) => {
        const res = await fetchPersonalSupabaseDeckCards(
          slot.slotId,
          slot.publicConfig as PersonalSupabasePublicConfig,
          slot.credentials as PersonalSupabaseCredentials,
          deckId
        );
        if (res.offline) {
          slotOffline = true;
          slotError = res.error;
          return;
        }
        extraTotalByDeck[deckId] = (extraTotalByDeck[deckId] ?? 0) + res.cards.length;
        const dueCount = res.cards.filter((c) => isCardDueNow(c, nowMs)).length;
        extraDueByDeck[deckId] = (extraDueByDeck[deckId] ?? 0) + dueCount;
      })
    );

    if (slotOffline) {
      offlineNotices.push({
        slotId: slot.slotId,
        label: slot.label,
        provider: slot.provider,
        reason: slotError,
      });
    }
  }

  return { extraDueByDeck, extraTotalByDeck, offlineNotices };
}

/**
 * Helper to look up a specific custom slot's decrypted config + credentials.
 */
export async function getDecryptedSlotById(
  userId: string,
  slotId: CustomStorageSlotId
): Promise<DecryptedStorageSlotRow | null> {
  const { slots } = await getUserDecryptedStorageSlots(userId);
  return slots.find((s) => s.slotId === slotId) ?? null;
}

export function isR2Config(
  slot: DecryptedStorageSlotRow
): slot is DecryptedStorageSlotRow & {
  publicConfig: R2S3PublicConfig;
  credentials: R2S3Credentials;
} {
  return slot.provider === "r2-s3";
}
