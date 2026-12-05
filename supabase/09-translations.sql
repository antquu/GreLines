do $$
begin
  if to_regclass('public.request_hits') is not null then
    raise exception 'this base already runs 18-security-2026-10.sql: running this older file again would reopen access';
  end if;
end;
$$;

create table if not exists public.translations (
  key text primary key,

  source_lang text not null default 'fr',
  target_lang text not null,

  source_text text not null,
  translated_text text not null,

  created_at timestamptz not null default now(),

  last_seen_at timestamptz not null default now()
);

create index if not exists translations_last_seen_idx
  on public.translations (last_seen_at);

alter table public.translations enable row level security;

drop policy if exists translations_read on public.translations;
create policy translations_read on public.translations
  for select using (true);

drop policy if exists translations_insert on public.translations;
create policy translations_insert on public.translations
  for insert with check (true);

drop policy if exists translations_touch on public.translations;
create policy translations_touch on public.translations
  for update using (true) with check (true);

create or replace function public.purge_translations()
returns integer
language sql
security definer
set search_path = public
as $$
  with gone as (
    delete from public.translations
    where last_seen_at < now() - interval '14 days'
    returning 1
  )
  select count(*)::int from gone;
$$;
