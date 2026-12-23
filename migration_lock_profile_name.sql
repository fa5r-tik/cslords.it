-- SQL Migration: Lock `public.profiles.full_name` and `public.profiles.avatar_url`
-- against direct client/user modifications.
-- Only trusted server operations (`service_role`, e.g., Microsoft Entra sync during OAuth
-- callback or background Graph sync) or database maintenance roles (`postgres`, `supabase_admin`,
-- `supabase_auth_admin`) may change `full_name` or `avatar_url`.
--
-- Rollback:
--   DROP TRIGGER IF EXISTS lock_profile_full_name_update ON public.profiles;
--   DROP FUNCTION IF EXISTS public.prevent_user_profile_name_change();

CREATE OR REPLACE FUNCTION public.prevent_user_profile_name_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
  IF (NEW.full_name IS DISTINCT FROM OLD.full_name)
     OR (NEW.avatar_url IS DISTINCT FROM OLD.avatar_url) THEN
    IF pg_catalog.current_user IN ('authenticated', 'anon') THEN
      RAISE EXCEPTION 'Forbidden: full_name and avatar_url are managed by Microsoft authentication and cannot be modified by users.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lock_profile_full_name_update ON public.profiles;

CREATE TRIGGER lock_profile_full_name_update
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_user_profile_name_change();
