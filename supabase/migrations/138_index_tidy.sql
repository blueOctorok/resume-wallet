-- 138: Add the missing Accio lookup indexes and drop exact duplicate indexes
--
-- Applied to the live database 2026-12-18. Found by that day's database scan.

-- Webhook matching looks orders up by Accio's own order numbers
-- (screening-webhook-match.ts). With no index, each lookup read the whole
-- table: about 183,000 lookups at 37 to 72 ms each.
CREATE INDEX IF NOT EXISTS idx_mvr_orders_accio_remote_suborder
  ON public.mvr_orders (accio_remote_suborder_number);
CREATE INDEX IF NOT EXISTS idx_mvr_orders_accio_remote_order
  ON public.mvr_orders (accio_remote_order_number);
CREATE INDEX IF NOT EXISTS idx_psp_orders_accio_remote_suborder
  ON public.psp_orders (accio_remote_suborder_number);
CREATE INDEX IF NOT EXISTS idx_psp_orders_accio_remote_order
  ON public.psp_orders (accio_remote_order_number);

-- Each index below is an exact copy of another index on the same column(s).
-- The copy that stays is the one that enforces a UNIQUE rule, so lookups are
-- just as fast and every write maintains one index instead of two.
DROP INDEX IF EXISTS public.idx_block_dev_github_user;
DROP INDEX IF EXISTS public.idx_block_dev_portfolio_user;
DROP INDEX IF EXISTS public.idx_block_dev_profile_user;
DROP INDEX IF EXISTS public.idx_block_driver_cdl_user;
DROP INDEX IF EXISTS public.idx_block_driver_emergency_user;
DROP INDEX IF EXISTS public.idx_block_driver_employment_user;
DROP INDEX IF EXISTS public.idx_block_driver_experience_user;
DROP INDEX IF EXISTS public.idx_block_driver_mvr_user;
DROP INDEX IF EXISTS public.idx_block_driver_psp_user_id;
DROP INDEX IF EXISTS public.idx_block_education_user;
DROP INDEX IF EXISTS public.idx_block_references_user;
DROP INDEX IF EXISTS public.idx_block_skills_user;
DROP INDEX IF EXISTS public.idx_companies_employer;
DROP INDEX IF EXISTS public.idx_evr_token;
DROP INDEX IF EXISTS public.idx_mvr_results_mvr_order_id;
DROP INDEX IF EXISTS public.idx_psp_results_psp_order_id;
DROP INDEX IF EXISTS public.recruiter_asks_token_idx;
DROP INDEX IF EXISTS public.idx_referrals_code;
DROP INDEX IF EXISTS public.idx_referrals_referred;
DROP INDEX IF EXISTS public.idx_user_profiles_user_id;
DROP INDEX IF EXISTS public.idx_users_wallet_address;

-- Two identical plain indexes; keep idx_evr_requests_next_attempt.
DROP INDEX IF EXISTS public.idx_evr_next_attempt;
