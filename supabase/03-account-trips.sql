do $$
begin
  if to_regclass('public.request_hits') is not null then
    raise exception 'this base already runs 18-security-2026-10.sql: running this older file again would reopen access';
  end if;
end;
$$;

create table if not exists public.oura_account_trips (
  id uuid primary key default gen_random_uuid(),
  card_code text not null,

  origin text,
  destination text,
  started_at timestamptz,
  ended_at timestamptz,

  legs jsonb not null default '[]'::jsonb,

  path jsonb not null default '[]'::jsonb,

  points integer not null default 0,
  travellers_helped integer not null default 0,

  created_at timestamptz not null default now()
);

alter table public.oura_account_trips enable row level security;

drop policy if exists "oura_account_trips_anon_all" on public.oura_account_trips;
create policy "oura_account_trips_anon_all"
  on public.oura_account_trips for all
  to anon, authenticated
  using (true)
  with check (true);

create index if not exists oura_account_trips_card_time_idx
  on public.oura_account_trips (card_code, created_at desc);
