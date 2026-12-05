
create table if not exists public.oura_terms_acceptances (
  id uuid primary key default gen_random_uuid(),
  card_code text not null,
  device_id text not null,
  terms_version text not null,
  accepted_at timestamptz not null default now()
);

create index if not exists oura_terms_acceptances_card_idx
  on public.oura_terms_acceptances (card_code);

alter table public.oura_terms_acceptances enable row level security;

create or replace function public.oura_terms_accept(p_code text, p_device text, p_version text)
returns void
language sql
security definer set search_path = public
as $$
  insert into public.oura_terms_acceptances (card_code, device_id, terms_version)
  values (public.oura_code(p_code), left(p_device, 100), left(p_version, 40));
$$;

grant execute on function public.oura_terms_accept(text, text, text) to anon, authenticated;
