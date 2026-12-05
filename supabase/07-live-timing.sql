do $$
begin
  if to_regclass('public.request_hits') is not null then
    raise exception 'this base already runs 18-security-2026-10.sql: running this older file again would reopen access';
  end if;
end;
$$;

create table if not exists public.line_observations (
  id uuid primary key default gen_random_uuid(),
  line_id text not null,
  from_stop text not null,
  scheduled_at timestamptz not null,
  to_stop text not null,
  observed_at timestamptz not null,
  delay_seconds integer not null,
  created_at timestamptz not null default now()
);

alter table public.line_observations enable row level security;

drop policy if exists "line_observations_anon_all" on public.line_observations;
create policy "line_observations_anon_all"
  on public.line_observations for all
  to anon, authenticated
  using (true)
  with check (true);

create index if not exists line_observations_line_time_idx
  on public.line_observations (line_id, observed_at desc);

create or replace function public.purge_line_observations() returns void as $$
  delete from public.line_observations where observed_at < now() - interval '24 hours';
$$ language sql;
