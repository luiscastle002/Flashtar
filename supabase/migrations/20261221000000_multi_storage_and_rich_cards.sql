-- ============================================================================
-- Flashtar: Multi-Database & Media Storage (Merged-Deck Model B) + Rich Cards
-- Non-destructive migration. Leaves user_google_drive_connections dormant.
-- ============================================================================

-- 1. Active storage slot preference on profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS active_storage_slot TEXT NOT NULL DEFAULT 'default-supabase'
  CHECK (active_storage_slot IN ('default-supabase', 'slot-1', 'slot-2'));

-- 2. Custom storage slot configurations (max 2 per user: slot-1, slot-2)
CREATE TABLE IF NOT EXISTS public.user_storage_slots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  slot_id TEXT NOT NULL CHECK (slot_id IN ('slot-1', 'slot-2')),
  provider TEXT NOT NULL CHECK (provider IN ('local-companion', 'personal-supabase', 'r2-s3')),
  label TEXT NOT NULL,
  -- Non-sensitive config (baseUrl, projectUrl, bucketName, endpointUrl, publicUrl, etc.)
  public_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  -- AES-256-GCM encrypted JSON string containing secrets (apiToken, anonKey, accessKeyId, secretAccessKey)
  encrypted_credentials TEXT NOT NULL,
  last_status TEXT NOT NULL DEFAULT 'unknown' CHECK (last_status IN ('connected', 'offline', 'unknown')),
  last_checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, slot_id)
);

CREATE INDEX IF NOT EXISTS idx_user_storage_slots_user_id
  ON public.user_storage_slots(user_id);

ALTER TABLE public.user_storage_slots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own storage slots" ON public.user_storage_slots;
CREATE POLICY "Users can manage own storage slots"
  ON public.user_storage_slots
  FOR ALL
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Reuse updated_at trigger if handle_updated_at_generic exists, otherwise create a local helper
CREATE OR REPLACE FUNCTION public.handle_user_storage_slots_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_user_storage_slots_updated_at ON public.user_storage_slots;
CREATE TRIGGER trigger_user_storage_slots_updated_at
  BEFORE UPDATE ON public.user_storage_slots
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_user_storage_slots_updated_at();

-- 3. Rich Media / Mizune optional fields on study_cards and flashcards
ALTER TABLE public.study_cards
  ADD COLUMN IF NOT EXISTS sentence TEXT,
  ADD COLUMN IF NOT EXISTS reading TEXT,
  ADD COLUMN IF NOT EXISTS definition TEXT,
  ADD COLUMN IF NOT EXISTS audio_url TEXT,
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS video_clip_url TEXT;

ALTER TABLE public.flashcards
  ADD COLUMN IF NOT EXISTS sentence TEXT,
  ADD COLUMN IF NOT EXISTS reading TEXT,
  ADD COLUMN IF NOT EXISTS definition TEXT,
  ADD COLUMN IF NOT EXISTS audio_url TEXT,
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS video_clip_url TEXT;
