do $$
begin
  if to_regclass('public.request_hits') is not null then
    raise exception 'this base already runs 18-security-2026-10.sql: running this older file again would reopen access';
  end if;
end;
$$;

create table if not exists public.campaign_hits (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  stop_id text,
  campaign text,
  medium text,
  created_at timestamptz not null default now()
);

alter table public.campaign_hits enable row level security;

drop policy if exists "campaign_hits_anon_insert" on public.campaign_hits;
create policy "campaign_hits_anon_insert"
  on public.campaign_hits for insert
  to anon, authenticated
  with check (true);

drop policy if exists "campaign_hits_anon_read" on public.campaign_hits;
create policy "campaign_hits_anon_read"
  on public.campaign_hits for select
  to anon, authenticated
  using (true);

create index if not exists campaign_hits_stop_idx on public.campaign_hits (stop_id, created_at desc);
create index if not exists campaign_hits_source_idx on public.campaign_hits (source, created_at desc);

drop view if exists public.campaign_stop_counts;
create view public.campaign_stop_counts as
select
  stop_id,
  source,
  count(*)::bigint as hits,
  max(created_at) as last_hit_at
from public.campaign_hits
where stop_id is not null
group by stop_id, source;

grant select on public.campaign_stop_counts to anon, authenticated;
