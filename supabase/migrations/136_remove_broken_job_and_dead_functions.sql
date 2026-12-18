-- 136: Remove a nightly job that has never worked and two dead functions
--
-- Applied to the live database 2026-12-18. Found by that day's database scan.

-- The nightly "expire employment verification requests" job sets
-- status = 'EXPIRED'. The table's status check does not allow that value and
-- the app has no such status, so the job has failed every night it found a
-- row (91 times). The app already treats a request as expired by comparing
-- token_expires_at to the clock when the link is opened, so nothing is lost.
-- Matched by its command rather than its job number so this is safe to re-run.
SELECT cron.unschedule(jobid)
FROM cron.job
WHERE command ILIKE '%employment_verification_requests%'
  AND command ILIKE '%EXPIRED%';

-- Both functions read or write driver_profiles, which was dropped. They would
-- crash if called. Nothing in the app or the database calls them.
DROP FUNCTION IF EXISTS public.increment_share_views(text);
DROP FUNCTION IF EXISTS public.sync_profile_from_resume(uuid);
