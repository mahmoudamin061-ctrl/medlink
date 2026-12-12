-- Stage 2 fix: patient/doctor timelines subscribe to record changes so a lab
-- delivery appears without a manual reload. lab_requests was added in 0005;
-- lab_results, visits and prescriptions were not in the realtime publication.
-- Idempotent: only adds tables that are not already published.
-- Until this runs, the app still works via the visible Refresh buttons.
do $$
declare t text;
begin
  foreach t in array array['lab_results', 'visits', 'prescriptions'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
