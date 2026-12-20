import type {
  CardStudyState,
  CardType,
  CustomStorageSlotId,
  StorageProviderType,
  StorageSlotId,
  StorageSlotStatus,
} from "@/types";

export interface LocalCompanionPublicConfig {
  baseUrl: string;
}

export interface LocalCompanionCredentials {
  apiToken: string;
}

export interface PersonalSupabasePublicConfig {
  projectUrl: string;
  bucketName: string;
}

export interface PersonalSupabaseCredentials {
  anonKey: string;
}

export interface R2S3PublicConfig {
  endpointUrl: string;
  bucketName: string;
  publicUrl: string;
}

export interface R2S3Credentials {
  accessKeyId: string;
  secretAccessKey: string;
}

export type StorageSlotPublicConfig =
  | LocalCompanionPublicConfig
  | PersonalSupabasePublicConfig
  | R2S3PublicConfig;

export type StorageSlotCredentials =
  | LocalCompanionCredentials
  | PersonalSupabaseCredentials
  | R2S3Credentials;

/**
 * Sanitized storage slot record safe to pass to client components.
 * Never includes decrypted secrets.
 */
export interface StorageSlotPublicInfo {
  id: string;
  slotId: CustomStorageSlotId;
  provider: StorageProviderType;
  label: string;
  publicConfig: StorageSlotPublicConfig;
  lastStatus: StorageSlotStatus;
  lastCheckedAt: string | null;
  hasCredentials: boolean;
}

/**
 * Client-usable config specifically for browser-to-localhost Local Companion slots.
 * Returned only to the authenticated owner via server action.
 */
export interface LocalCompanionClientConfig {
  slotId: CustomStorageSlotId;
  label: string;
  baseUrl: string;
  apiToken: string;
}

export interface OfflineSlotNotice {
  slotId: CustomStorageSlotId;
  label: string;
  provider: StorageProviderType;
  reason?: string;
}

export interface RichCardFields {
  sentence?: string | null;
  reading?: string | null;
  definition?: string | null;
  audio_url?: string | null;
  image_url?: string | null;
  video_clip_url?: string | null;
}

/**
 * Exact JSON shape returned by Local Companion Server GET /decks/{deck_id}/cards
 * and POST /decks/{deck_id}/cards -> { card }.
 */
export interface CompanionCardPayload {
  id: string;
  deck_id: string;
  front: string;
  back: string;
  card_type?: CardType;
  sentence?: string | null;
  reading?: string | null;
  definition?: string | null;
  audio_url?: string | null;
  image_url?: string | null;
  video_clip_url?: string | null;
  // SRS scheduling fields matching Flashtar's study_cards schema
  state?: CardStudyState;
  due_at?: string;
  last_reviewed_at?: string | null;
  ease_factor?: number;
  interval_days?: number;
  repetitions?: number;
  lapse_count?: number;
  learning_step_index?: number;
  tags?: string[];
  is_flagged?: boolean;
  position?: number;
  created_at?: string;
  updated_at?: string;
}

/**
 * Exact JSON body sent to Local Companion Server PATCH /cards/{card_id}
 * for both SRS review updates and card content edits.
 */
export interface CompanionCardPatchPayload {
  front?: string;
  back?: string;
  card_type?: CardType;
  sentence?: string | null;
  reading?: string | null;
  definition?: string | null;
  audio_url?: string | null;
  image_url?: string | null;
  video_clip_url?: string | null;
  state?: CardStudyState;
  due_at?: string;
  last_reviewed_at?: string | null;
  ease_factor?: number;
  interval_days?: number;
  repetitions?: number;
  lapse_count?: number;
  learning_step_index?: number;
  tags?: string[];
  is_flagged?: boolean;
}

export interface StorageOverviewState {
  activeSlot: StorageSlotId;
  slots: StorageSlotPublicInfo[];
}

export const DEFAULT_LOCAL_COMPANION_URL = "http://127.0.0.1:8766";
export const DEFAULT_SUPABASE_BUCKET = "flashtar-media";
export const EXTERNAL_DB_TIMEOUT_MS = 1800;
