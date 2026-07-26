-- Support phone numbers (plain, owner-set, max 2) that the ordering agent shares
-- with customers, plus a per-business toggle for whether they're WhatsApp-reachable.
alter table public.businesses
  add column if not exists support_phones text[] not null default '{}',
  add column if not exists support_whatsapp_enabled boolean not null default false;

do $$ begin
  alter table public.businesses
    add constraint businesses_support_phones_max2
    check (coalesce(array_length(support_phones, 1), 0) <= 2);
exception when duplicate_object then null; end $$;

comment on column public.businesses.support_phones is
  'Owner-set support phone numbers (E.164), max 2. Shared by the ordering agent.';
comment on column public.businesses.support_whatsapp_enabled is
  'When true, support numbers are presented as reachable on WhatsApp as well as call.';

-- Escalations the ordering agent raises when a customer completes an order or
-- gets stuck and may need a human. The owner works these off the dashboard.
create table if not exists public.support_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  customer_phone text,
  customer_name text,
  reason text,
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists support_requests_business_open_idx
  on public.support_requests (business_id, status, created_at desc);

alter table public.support_requests enable row level security;

-- RLS only takes effect after table-level privileges are granted. A raw CREATE
-- TABLE (unlike the Supabase dashboard flow) does not grant the API roles, so
-- without this the authenticated role gets "permission denied" before RLS is
-- even evaluated. Inserts come from the service role, which already has grants.
grant select, update on public.support_requests to authenticated;

-- Members of the owning organization can read + resolve their requests. Inserts
-- come from the agent via the service-role key, which bypasses RLS.
do $$ begin
  create policy support_requests_select on public.support_requests
    for select using (
      business_id in (
        select b.id from public.businesses b
        join public.organization_members om on om.organization_id = b.organization_id
        where om.user_id = auth.uid()
      )
    );
exception when duplicate_object then null; end $$;

do $$ begin
  create policy support_requests_update on public.support_requests
    for update using (
      business_id in (
        select b.id from public.businesses b
        join public.organization_members om on om.organization_id = b.organization_id
        where om.user_id = auth.uid()
      )
    );
exception when duplicate_object then null; end $$;
