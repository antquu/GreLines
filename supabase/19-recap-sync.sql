-- recap of the year, shared between the devices of one oura card
-- each device keeps its own slot, so nothing is ever counted twice
-- rows are deleted on 1 march of the following year

create table if not exists public.oura_recaps (
  card_code text not null,
  year integer not null,
  devices jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (card_code, year)
);

alter table public.oura_recaps enable row level security;
revoke all on public.oura_recaps from anon, authenticated;

create or replace function public.oura_recap_sync(p_code text, p_device text, p_year integer, p_data jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  code text := public.oura_code(p_code);
  merged jsonb;
begin
  perform public.oura_guard(array[p_code]);
  perform public.rate_check_subject('oura-recap', code, 200, interval '1 day');
  if p_year not between 2026 and 2100
     or coalesce(p_device, '') !~ '^[A-Za-z0-9-]{6,64}$'
     or (p_data is not null and (jsonb_typeof(p_data) <> 'object' or pg_column_size(p_data) > 150000)) then
    raise exception 'invalid recap' using errcode = '22023';
  end if;

  delete from public.oura_recaps where now() >= make_date(year + 1, 3, 1);
  if now() >= make_date(p_year + 1, 3, 1) then
    return '{}'::jsonb;
  end if;
  if not exists (select 1 from public.oura_accounts where card_code = code) then
    return '{}'::jsonb;
  end if;

  if p_data is not null then
    insert into public.oura_recaps (card_code, year, devices, updated_at)
    values (code, p_year, jsonb_build_object(p_device, p_data), now())
    on conflict (card_code, year) do update
      set devices = public.oura_recaps.devices || jsonb_build_object(p_device, p_data),
          updated_at = now();
  end if;

  select devices into merged from public.oura_recaps where card_code = code and year = p_year;
  if merged is null then
    return '{}'::jsonb;
  end if;
  if (select count(*) from jsonb_object_keys(merged)) > 8 then
    update public.oura_recaps
       set devices = jsonb_build_object(p_device, merged -> p_device)
     where card_code = code and year = p_year and merged ? p_device;
    return '{}'::jsonb;
  end if;
  return merged - p_device;
end;
$$;

grant execute on function public.oura_recap_sync(text, text, integer, jsonb) to anon, authenticated;

-- daily cleanup when pg_cron is turned on in the project
do $outer$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'oura-recaps-cleanup',
      '0 4 * * *',
      $job$delete from public.oura_recaps where now() >= make_date(year + 1, 3, 1)$job$
    );
  end if;
end;
$outer$;
