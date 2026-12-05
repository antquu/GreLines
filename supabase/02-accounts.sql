do $$
begin
  if to_regclass('public.request_hits') is not null then
    raise exception 'this base already runs 18-security-2026-10.sql: running this older file again would reopen access';
  end if;
end;
$$;

create table if not exists public.oura_accounts (
  card_code text primary key,

  first_name text,
  last_name text,

  pseudo text not null unique,

  avatar_emoji text,

  points integer not null default 0,
  trips integer not null default 0,
  travellers_helped integer not null default 0,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.oura_accounts enable row level security;

drop policy if exists "oura_accounts_anon_all" on public.oura_accounts;
create policy "oura_accounts_anon_all"
  on public.oura_accounts for all
  to anon, authenticated
  using (true)
  with check (true);

create unique index if not exists oura_accounts_pseudo_idx
  on public.oura_accounts (lower(pseudo));

create or replace function public.credit_oura_account(
  p_card_code text,
  p_points integer,
  p_trips integer,
  p_helped integer
) returns void as $$
  update public.oura_accounts
     set points = points + coalesce(p_points, 0),
         trips = trips + coalesce(p_trips, 0),
         travellers_helped = travellers_helped + coalesce(p_helped, 0),
         updated_at = now()
   where card_code = p_card_code;
$$ language sql;

alter table public.oura_accounts add column if not exists avatar_path text;
