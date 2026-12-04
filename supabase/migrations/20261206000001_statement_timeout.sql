-- Signed-in users get a longer limit for one database call: 30 seconds instead of Supabase's default (8).
-- The site load (app_load) is one call that returns the units, every flag with its stages and places, and the SMU readings,
-- so on a small Supabase plan it can pass 8 seconds once a site holds months of history ("canceling statement due to statement timeout").
-- Only authenticated sessions change; the anon role and the owner keep their limits.
alter role authenticated set statement_timeout = '30s';
notify pgrst, 'reload config';
