-- Stream support_requests so the sidebar alert appears the moment the agent
-- escalates, instead of on the next poll or page refresh.
--
-- The owner is typically sitting on the dashboard when a customer asks for a
-- human; a 60-second poll made the alert feel like it only arrived on refresh.
-- orders/drivers/assignments are already published for the Kanban board.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename = 'support_requests'
  ) then
    alter publication supabase_realtime add table public.support_requests;
  end if;
end $$;
