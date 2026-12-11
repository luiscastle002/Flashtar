-- Migration: Remove subscription dependencies from database triggers & set flat 10,000 card limit
-- Non-destructive: does NOT drop public.subscriptions or modify any existing user data.

-- 1. Replace check_user_card_limit() to enforce a flat 10,000 cards/user cap without querying public.subscriptions
CREATE OR REPLACE FUNCTION public.check_user_card_limit()
RETURNS TRIGGER AS $$
DECLARE
  v_card_count integer;
  v_limit CONSTANT integer := 10000;
BEGIN
  -- Count existing study cards owned by this user
  SELECT COUNT(*)::integer INTO v_card_count
  FROM public.study_cards
  WHERE user_id = NEW.user_id;

  IF v_card_count >= v_limit THEN
    RAISE EXCEPTION 'errors.study_decks.limit_reached' USING DETAIL = v_limit::text;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 2. Drop free-tier 30-day review log purging function
DROP FUNCTION IF EXISTS public.purge_expired_free_logs();

-- 3. Update handle_new_user() so new signups no longer insert into public.subscriptions
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url, preferred_language)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name'),
    NEW.raw_user_meta_data->>'avatar_url',
    COALESCE(NEW.raw_user_meta_data->>'preferred_language', 'en')
  );

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
