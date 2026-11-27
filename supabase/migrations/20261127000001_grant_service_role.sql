-- Newer Supabase projects don't auto-grant table access. Only the backend's service role gets it;
-- anon/authenticated still have nothing (RLS on, no policies).
grant select, insert, update on public.settings to service_role;
grant select, insert, update on public.notes to service_role;
