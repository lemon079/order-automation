-- Business profile images (audit: first use of Supabase Storage in this project).
--
-- Objects are stored as "<business_id>/logo.<ext>". The bucket is public-read
-- because a logo is not sensitive and is rendered in contexts without a
-- session; every WRITE policy verifies the caller belongs to the organisation
-- owning that business, so a member of org A cannot overwrite org B's logo by
-- guessing the path.

alter table public.businesses add column if not exists logo_url text;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('business-logos', 'business-logos', true, 2097152,
        array['image/png','image/jpeg','image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "business logos are publicly readable" on storage.objects;
create policy "business logos are publicly readable"
  on storage.objects for select
  using (bucket_id = 'business-logos');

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
        and b.id::text = (storage.foldername(name))[1]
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
        and b.id::text = (storage.foldername(name))[1]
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
        and b.id::text = (storage.foldername(name))[1]
    )
  );
