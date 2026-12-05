do $$
begin
  if to_regclass('public.request_hits') is not null then
    raise exception 'this base already runs 18-security-2026-10.sql: running this older file again would reopen access';
  end if;
end;
$$;

create table if not exists public.oura_holders (
  card_code text primary key,
  first_name text,
  last_name text,
  birth_date date,
  expires_at timestamptz,
  contract_label text,
  contract_starting_at timestamptz,
  contract_ending_at timestamptz,
  network_label text,
  photo_path text,
  is_expired boolean not null default false,
  is_blacklisted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.oura_holders enable row level security;

drop policy if exists "oura_holders_anon_all" on public.oura_holders;
create policy "oura_holders_anon_all"
  on public.oura_holders for all
  to anon, authenticated
  using (true)
  with check (true);

drop trigger if exists oura_holders_updated_at on public.oura_holders;
create trigger oura_holders_updated_at
  before update on public.oura_holders
  for each row execute function public.set_updated_at();

create table if not exists public.oura_cards (
  id uuid primary key default gen_random_uuid(),
  device_id text not null,
  card_code text not null references public.oura_holders (card_code) on delete cascade,
  created_at timestamptz not null default now(),
  unique (device_id, card_code)
);

alter table public.oura_cards enable row level security;

drop policy if exists "oura_cards_anon_all" on public.oura_cards;
create policy "oura_cards_anon_all"
  on public.oura_cards for all
  to anon, authenticated
  using (true)
  with check (true);

create index if not exists oura_cards_device_idx on public.oura_cards (device_id, created_at);

drop view if exists public.oura_riders;
create view public.oura_riders as
select
  card.id,
  card.device_id,
  card.created_at as linked_at,
  holder.card_code,
  holder.first_name,
  holder.last_name,
  holder.birth_date,
  holder.expires_at,
  holder.contract_label,
  holder.contract_starting_at,
  holder.contract_ending_at,
  holder.network_label,
  holder.photo_path,
  holder.is_expired,
  holder.is_blacklisted,
  holder.created_at,
  holder.updated_at
from public.oura_cards card
join public.oura_holders holder on holder.card_code = card.card_code;

grant select on public.oura_riders to anon, authenticated;

insert into storage.buckets (id, name, public)
values ('oura-photos', 'oura-photos', true)
on conflict (id) do nothing;

drop policy if exists "oura_photos_anon_read" on storage.objects;
create policy "oura_photos_anon_read"
  on storage.objects for select
  to anon, authenticated
  using (bucket_id = 'oura-photos');

drop policy if exists "oura_photos_anon_write" on storage.objects;
create policy "oura_photos_anon_write"
  on storage.objects for insert
  to anon, authenticated
  with check (bucket_id = 'oura-photos');

drop policy if exists "oura_photos_anon_delete" on storage.objects;
create policy "oura_photos_anon_delete"
  on storage.objects for delete
  to anon, authenticated
  using (bucket_id = 'oura-photos');

alter table public.oura_holders add column if not exists is_test boolean not null default false;

drop view if exists public.oura_riders;
create view public.oura_riders as
select
  card.id,
  card.device_id,
  card.created_at as linked_at,
  holder.card_code,
  holder.first_name,
  holder.last_name,
  holder.birth_date,
  holder.expires_at,
  holder.contract_label,
  holder.contract_starting_at,
  holder.contract_ending_at,
  holder.network_label,
  holder.photo_path,
  holder.is_expired,
  holder.is_blacklisted,
  holder.is_test,
  holder.created_at,
  holder.updated_at
from public.oura_cards card
join public.oura_holders holder on holder.card_code = card.card_code;

grant select on public.oura_riders to anon, authenticated;

create table if not exists public.oura_notifications (
  id uuid primary key default gen_random_uuid(),
  card_code text not null references public.oura_holders (card_code) on delete cascade,
  title text not null,
  body text,
  kind text not null default 'message',
  created_at timestamptz not null default now()
);

alter table public.oura_notifications enable row level security;

drop policy if exists "oura_notifications_anon_all" on public.oura_notifications;
create policy "oura_notifications_anon_all"
  on public.oura_notifications for all
  to anon, authenticated
  using (true)
  with check (true);

create index if not exists oura_notifications_card_idx
  on public.oura_notifications (card_code, created_at desc);

alter table public.oura_holders add column if not exists is_disabled boolean not null default false;

drop view if exists public.oura_riders;
create view public.oura_riders as
select
  card.id,
  card.device_id,
  card.created_at as linked_at,
  holder.card_code,
  holder.first_name,
  holder.last_name,
  holder.birth_date,
  holder.expires_at,
  holder.contract_label,
  holder.contract_starting_at,
  holder.contract_ending_at,
  holder.network_label,
  holder.photo_path,
  holder.is_expired,
  holder.is_blacklisted,
  holder.is_test,
  holder.is_disabled,
  holder.created_at,
  holder.updated_at
from public.oura_cards card
join public.oura_holders holder on holder.card_code = card.card_code;

grant select on public.oura_riders to anon, authenticated;

alter table public.oura_holders add column if not exists is_locked boolean not null default false;
alter table public.oura_holders add column if not exists is_invalid boolean not null default false;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'oura_holders'
  ) then
    alter publication supabase_realtime add table public.oura_holders;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'oura_notifications'
  ) then
    alter publication supabase_realtime add table public.oura_notifications;
  end if;
end;
$$;

alter table public.oura_notifications
  add column if not exists links jsonb not null default '[]'::jsonb;
