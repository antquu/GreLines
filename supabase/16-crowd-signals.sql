do $$
begin
  if to_regclass('public.request_hits') is not null then
    raise exception 'this base already runs 18-security-2026-10.sql: running this older file again would reopen access';
  end if;
end;
$$;

create table if not exists public.crowd_signals (
  id uuid primary key default gen_random_uuid(),

  kind text not null check (kind in ('crowding', 'delay', 'ghost', 'access')),

  line_id text,
  stop_id text,
  stop_name text,

  value smallint not null check (value between 1 and 3),

  slot_bucket smallint not null,

  reported_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.crowd_signals enable row level security;

drop policy if exists "crowd_signals_anon_all" on public.crowd_signals;
create policy "crowd_signals_anon_all"
  on public.crowd_signals for all
  to anon, authenticated
  using (true)
  with check (true);

create index if not exists crowd_signals_stop_time_idx
  on public.crowd_signals (stop_id, reported_at desc);
create index if not exists crowd_signals_line_time_idx
  on public.crowd_signals (line_id, reported_at desc);
create index if not exists crowd_signals_slot_idx
  on public.crowd_signals (slot_bucket, line_id, reported_at desc);

create or replace function public.purge_crowd_signals() returns void as $$
  delete from public.crowd_signals where reported_at < now() - interval '60 days';
$$ language sql;
