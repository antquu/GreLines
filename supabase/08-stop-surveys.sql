do $$
begin
  if to_regclass('public.request_hits') is not null then
    raise exception 'this base already runs 18-security-2026-10.sql: running this older file again would reopen access';
  end if;
end;
$$;

create table if not exists public.stop_surveys (
  id uuid primary key default gen_random_uuid(),
  stop_id text not null,
  stop_name text,

  display_readable smallint,
  shelter_condition smallint,
  feels_safe smallint,

  comment text,
  answered_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.stop_surveys enable row level security;

drop policy if exists "stop_surveys_anon_all" on public.stop_surveys;
create policy "stop_surveys_anon_all"
  on public.stop_surveys for all
  to anon, authenticated
  using (true)
  with check (true);

create index if not exists stop_surveys_stop_time_idx
  on public.stop_surveys (stop_id, answered_at desc);
