-- Fix the business-logo write policies, which rejected every upload.
--
-- 20260721160000 wrote `storage.foldername(name)`. Inside the EXISTS the
-- `businesses b` alias is in scope, so Postgres bound the unqualified `name` to
-- b.name — the business's display name — instead of storage.objects.name. The
-- comparison was then "is this business's id equal to its own name", which is
-- never true, so INSERT/UPDATE/DELETE were denied for everyone.
--
-- The object row is referenced as `objects` inside a policy on storage.objects.
-- The UPDATE policy also gains a WITH CHECK: USING alone lets a caller move an
-- object out of their own folder, and supabase-js's upsert path takes UPDATE.

drop policy if exists "members upload their business logo" on storage.objects;
create policy "members upload their business logo"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'business-logos'
    and exists (
      select 1 from public.businesses b
      join public.organization_members om
        on om.organization_id = b.organization_id
      where om.user_id = auth.uid()
        and b.id::text = (storage.foldername(objects.name))[1]
    )
  );

drop policy if exists "members replace their business logo" on storage.objects;
create policy "members replace their business logo"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'business-logos'
    and exists (
      select 1 from public.businesses b
      join public.organization_members om
        on om.organization_id = b.organization_id
      where om.user_id = auth.uid()
        and b.id::text = (storage.foldername(objects.name))[1]
    )
  )
  with check (
    bucket_id = 'business-logos'
    and exists (
      select 1 from public.businesses b
      join public.organization_members om
        on om.organization_id = b.organization_id
      where om.user_id = auth.uid()
        and b.id::text = (storage.foldername(objects.name))[1]
    )
  );

drop policy if exists "members delete their business logo" on storage.objects;
create policy "members delete their business logo"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'business-logos'
    and exists (
      select 1 from public.businesses b
      join public.organization_members om
        on om.organization_id = b.organization_id
      where om.user_id = auth.uid()
        and b.id::text = (storage.foldername(objects.name))[1]
    )
  );
