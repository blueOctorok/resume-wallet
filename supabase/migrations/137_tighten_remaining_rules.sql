-- 137: Tighten the remaining row rules
--
-- Applied to the live database 2026-12-18. Found by that day's database scan.
-- Follows 135.
--
-- Every write below already goes through the server with the service-role key,
-- which skips row rules. Dropping a rule here removes a way around the server;
-- it does not change what the app can do.

-- users: a signed-in user could change any column on their own row, including
-- role, and anyone could insert a row. Reading your own row stays allowed.
DROP POLICY IF EXISTS "Users can update own profile" ON public.users;
DROP POLICY IF EXISTS "Allow user registration" ON public.users;

-- mvr_orders: a signed-in driver could insert their own "completed" MVR order.
-- Orders are only ever placed by the server after consent and payment.
DROP POLICY IF EXISTS "Drivers can create their own MVR orders" ON public.mvr_orders;

-- driver_leads: anyone could insert leads. The server creates them.
DROP POLICY IF EXISTS "Anyone can create leads" ON public.driver_leads;

-- Wallet-era rules. They identify a person by wallet address, which no login
-- carries any more, and two of them trust an "x-wallet-address" header that
-- any caller can set. These tables become server-only.
DROP POLICY IF EXISTS "Users view own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users update own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users can read own ava_chat_usage" ON public.ava_chat_usage;
DROP POLICY IF EXISTS "Candidates read own career_card_views" ON public.career_card_views;
