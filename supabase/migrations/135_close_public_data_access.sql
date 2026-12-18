-- 135: Close public read/write access to driver data
--
-- Applied to the live database 2026-12-18. Found by that day's database scan.
--
-- The problem: Supabase gives the browser a public key (the "anon" key). What
-- that key may touch is decided only by row-level-security rules. Three kinds
-- of mistakes left driver data open to anyone holding that key:
--
--   1. The career_cards view runs with its creator's rights, so it skips every
--      row rule, and signed-out visitors were allowed to read it.
--   2. Eight rules named "Service role ..." were never limited to the service
--      role, so they apply to everybody. The server never needed them: the
--      service role skips row rules entirely.
--   3. Database functions could be called by signed-out visitors.
--
-- The app is unaffected: every one of these objects is read and written by the
-- server with the service-role key (checked against the code and against the
-- database's own query statistics).

-- 1. career_cards: obey the caller's row rules, and only the server may read it.
ALTER VIEW public.career_cards SET (security_invoker = true);
REVOKE ALL ON public.career_cards FROM anon, authenticated;

-- 2. Remove the rules that were open to everybody. The "own row" rules on
--    user_profiles, mvr_orders and mvr_results stay in place.
DROP POLICY IF EXISTS "Service role full access" ON public.user_profiles;
DROP POLICY IF EXISTS "Service role manages career card lenses" ON public.career_card_lenses;
DROP POLICY IF EXISTS "Service role manages lens drafts" ON public.career_card_lens_drafts;
DROP POLICY IF EXISTS "Service role manages access requests" ON public.employer_access_requests;
DROP POLICY IF EXISTS "Service role manages storm distributions" ON public.storm_distributions;
DROP POLICY IF EXISTS "Service role can update MVR orders" ON public.mvr_orders;
DROP POLICY IF EXISTS "Service role can insert MVR results" ON public.mvr_results;
DROP POLICY IF EXISTS "Service role can update MVR results" ON public.mvr_results;

-- 3. Only the server may call database functions. Triggers keep working: a
--    trigger does not check the caller's permission to run its function.
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC, anon, authenticated;
