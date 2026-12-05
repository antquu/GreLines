do $$
begin
  if to_regclass('public.request_hits') is not null then
    raise exception 'this base already runs 18-security-2026-10.sql: running this older file again would reopen access';
  end if;
end;
$$;

create extension if not exists unaccent with schema extensions;

drop policy if exists "oura_holders_anon_all" on public.oura_holders;
drop policy if exists "oura_cards_anon_all" on public.oura_cards;
drop policy if exists "oura_notifications_anon_all" on public.oura_notifications;
drop policy if exists "oura_accounts_anon_all" on public.oura_accounts;
drop policy if exists "oura_account_trips_anon_all" on public.oura_account_trips;

revoke all on public.oura_holders from anon, authenticated;
revoke all on public.oura_cards from anon, authenticated;
revoke all on public.oura_notifications from anon, authenticated;
revoke all on public.oura_accounts from anon, authenticated;
revoke all on public.oura_account_trips from anon, authenticated;

revoke all on public.oura_riders from anon, authenticated;

drop policy if exists "oura_photos_anon_read" on storage.objects;
drop policy if exists "oura_photos_anon_delete" on storage.objects;

do $$
declare
  t text;
begin
  foreach t in array array['crowd_signals', 'line_observations', 'stop_surveys'] loop
    if to_regclass('public.' || t) is null then
      continue;
    end if;
    execute format('drop policy if exists %I on public.%I', t || '_anon_all', t);
    execute format('drop policy if exists %I on public.%I', t || '_anon_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_anon_insert', t);
    execute format(
      'create policy %I on public.%I for select to anon, authenticated using (true)',
      t || '_anon_read', t);
    execute format(
      'create policy %I on public.%I for insert to anon, authenticated with check (true)',
      t || '_anon_insert', t);
  end loop;
end;
$$;

create or replace function public.oura_code(p_raw text)
returns text
language sql
immutable
as $$
  select case
    when length(regexp_replace(coalesce(p_raw, ''), '\D', '', 'g')) <= 10
      then lpad(regexp_replace(coalesce(p_raw, ''), '\D', '', 'g'), 10, '0')
    else right(regexp_replace(coalesce(p_raw, ''), '\D', '', 'g'), 10)
  end;
$$;

create or replace function public.oura_name_key(p_name text)
returns text
language sql
stable
set search_path = public, extensions
as $$
  select lower(regexp_replace(unaccent(coalesce(p_name, '')), '[^a-zA-Z]', '', 'g'));
$$;

create or replace function public.crm_assert_staff(p_actor_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if p_actor_id is null or public.crm_role_of(p_actor_id) is null then
    raise exception 'Compte demandeur inconnu.' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.oura_code(text) from public, anon, authenticated;
revoke all on function public.oura_name_key(text) from public, anon, authenticated;
revoke all on function public.crm_assert_staff(uuid) from public, anon, authenticated;

create or replace function public.oura_holder_get(p_code text)
returns setof public.oura_holders
language sql
stable
security definer set search_path = public
as $$
  select * from public.oura_holders where card_code = public.oura_code(p_code);
$$;

create or replace function public.oura_holders_get(p_codes text[])
returns setof public.oura_holders
language sql
stable
security definer set search_path = public
as $$
  select h.*
    from public.oura_holders h
   where h.card_code in (
     select public.oura_code(c) from unnest(p_codes[1:50]) as c
   );
$$;

create or replace function public.oura_device_cards(p_device text)
returns setof text
language sql
stable
security definer set search_path = public
as $$
  select card_code
    from public.oura_cards
   where device_id = p_device
   order by created_at;
$$;

create or replace function public.oura_card_link(p_device text, p_code text)
returns void
language sql
security definer set search_path = public
as $$
  insert into public.oura_cards (device_id, card_code)
  select p_device, public.oura_code(p_code)
   where exists (select 1 from public.oura_holders where card_code = public.oura_code(p_code))
  on conflict (device_id, card_code) do nothing;
$$;

create or replace function public.oura_card_unlink(p_device text, p_code text)
returns void
language sql
security definer set search_path = public
as $$
  delete from public.oura_cards
   where device_id = p_device and card_code = public.oura_code(p_code);
$$;

create or replace function public.oura_holder_save(
  p_code text,
  p_first_name text,
  p_last_name text,
  p_birth_date date,
  p_expires_at timestamptz,
  p_contract_label text,
  p_contract_starting_at timestamptz,
  p_contract_ending_at timestamptz,
  p_network_label text,
  p_photo_path text,
  p_is_expired boolean,
  p_is_blacklisted boolean,
  p_is_locked boolean,
  p_is_invalid boolean
)
returns setof public.oura_holders
language sql
security definer set search_path = public
as $$
  insert into public.oura_holders as h (
    card_code, first_name, last_name, birth_date, expires_at,
    contract_label, contract_starting_at, contract_ending_at, network_label,
    photo_path, is_expired, is_blacklisted, is_locked, is_invalid
  ) values (
    public.oura_code(p_code), nullif(trim(p_first_name), ''), nullif(trim(p_last_name), ''),
    p_birth_date, p_expires_at,
    p_contract_label, p_contract_starting_at, p_contract_ending_at, p_network_label,
    p_photo_path, coalesce(p_is_expired, false), coalesce(p_is_blacklisted, false),
    coalesce(p_is_locked, false), coalesce(p_is_invalid, false)
  )
  on conflict (card_code) do update set
    first_name = excluded.first_name,
    last_name = excluded.last_name,
    birth_date = excluded.birth_date,
    expires_at = excluded.expires_at,
    contract_label = excluded.contract_label,
    contract_starting_at = excluded.contract_starting_at,
    contract_ending_at = excluded.contract_ending_at,
    network_label = excluded.network_label,
    photo_path = coalesce(excluded.photo_path, h.photo_path),
    is_expired = excluded.is_expired,
    is_blacklisted = excluded.is_blacklisted,
    is_locked = excluded.is_locked,
    is_invalid = excluded.is_invalid
  returning h.*;
$$;

create or replace function public.oura_test_card_save(
  p_code text,
  p_first_name text,
  p_last_name text,
  p_photo_path text
)
returns setof public.oura_holders
language sql
security definer set search_path = public
as $$
  update public.oura_holders
     set first_name = nullif(trim(p_first_name), ''),
         last_name = nullif(trim(p_last_name), ''),
         photo_path = coalesce(p_photo_path, photo_path)
   where card_code = public.oura_code(p_code)
     and is_test
  returning *;
$$;

create or replace function public.oura_holder_disable(p_code text)
returns void
language sql
security definer set search_path = public
as $$
  update public.oura_holders
     set is_disabled = true
   where card_code = public.oura_code(p_code);
$$;

create or replace function public.oura_notifications_list(p_code text, p_limit integer default 10)
returns setof public.oura_notifications
language sql
stable
security definer set search_path = public
as $$
  select *
    from public.oura_notifications
   where card_code = public.oura_code(p_code)
   order by created_at desc
   limit least(greatest(coalesce(p_limit, 10), 1), 50);
$$;

create or replace function public.oura_wallet_announce(p_code text)
returns void
language sql
security definer set search_path = public
as $$
  insert into public.oura_notifications (card_code, title, body, kind)
  select public.oura_code(p_code),
         'Carte ajoutée à un GreLines Wallet',
         'Quelqu''un vient d''ajouter cette carte à son portefeuille GreLines. Si ce n''est pas vous, retirez-la de cet appareil et prévenez le réseau.',
         'wallet'
   where exists (select 1 from public.oura_holders where card_code = public.oura_code(p_code));
$$;

create or replace function public.oura_last_change(p_codes text[])
returns timestamptz
language sql
stable
security definer set search_path = public
as $$
  with codes as (select public.oura_code(c) as code from unnest(p_codes[1:50]) as c)
  select greatest(
    (select max(h.updated_at) from public.oura_holders h join codes on codes.code = h.card_code),
    (select max(n.created_at) from public.oura_notifications n join codes on codes.code = n.card_code)
  );
$$;

grant execute on function public.oura_holder_get(text) to anon, authenticated;
grant execute on function public.oura_holders_get(text[]) to anon, authenticated;
grant execute on function public.oura_device_cards(text) to anon, authenticated;
grant execute on function public.oura_card_link(text, text) to anon, authenticated;
grant execute on function public.oura_card_unlink(text, text) to anon, authenticated;
grant execute on function public.oura_holder_save(text, text, text, date, timestamptz, text, timestamptz, timestamptz, text, text, boolean, boolean, boolean, boolean) to anon, authenticated;
grant execute on function public.oura_test_card_save(text, text, text, text) to anon, authenticated;
grant execute on function public.oura_holder_disable(text) to anon, authenticated;
grant execute on function public.oura_notifications_list(text, integer) to anon, authenticated;
grant execute on function public.oura_wallet_announce(text) to anon, authenticated;
grant execute on function public.oura_last_change(text[]) to anon, authenticated;

create or replace function public.oura_account_get(p_code text)
returns setof public.oura_accounts
language sql
stable
security definer set search_path = public
as $$
  select * from public.oura_accounts where card_code = public.oura_code(p_code);
$$;

create or replace function public.oura_account_create(
  p_code text,
  p_first_name text,
  p_last_name text,
  p_pseudo text,
  p_avatar_emoji text,
  p_avatar_path text
)
returns setof public.oura_accounts
language sql
security definer set search_path = public
as $$
  insert into public.oura_accounts as a (card_code, first_name, last_name, pseudo, avatar_emoji, avatar_path, updated_at)
  values (public.oura_code(p_code), p_first_name, p_last_name, p_pseudo, p_avatar_emoji, p_avatar_path, now())
  on conflict (card_code) do update set
    first_name = excluded.first_name,
    last_name = excluded.last_name,
    pseudo = excluded.pseudo,
    avatar_emoji = excluded.avatar_emoji,
    avatar_path = excluded.avatar_path,
    updated_at = now()
  returning a.*;
$$;

create or replace function public.oura_account_update(p_code text, p_changes jsonb)
returns boolean
language plpgsql
security definer set search_path = public
as $$
declare
  changed integer;
begin
  update public.oura_accounts
     set pseudo = coalesce(p_changes->>'pseudo', pseudo),
         avatar_emoji = case when p_changes ? 'avatar_emoji' then p_changes->>'avatar_emoji' else avatar_emoji end,
         avatar_path = case when p_changes ? 'avatar_path' then p_changes->>'avatar_path' else avatar_path end,
         updated_at = now()
   where card_code = public.oura_code(p_code);
  get diagnostics changed = row_count;
  return changed > 0;
end;
$$;

create or replace function public.oura_pseudo_free(p_pseudo text, p_except_code text default null)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select not exists (
    select 1 from public.oura_accounts
     where pseudo ilike p_pseudo
       and (p_except_code is null or card_code <> public.oura_code(p_except_code))
  );
$$;

create or replace function public.credit_oura_account(
  p_card_code text,
  p_points integer,
  p_trips integer,
  p_helped integer
)
returns void
language sql
security definer set search_path = public
as $$
  update public.oura_accounts
     set points = points + coalesce(p_points, 0),
         trips = trips + coalesce(p_trips, 0),
         travellers_helped = travellers_helped + coalesce(p_helped, 0),
         updated_at = now()
   where card_code = public.oura_code(p_card_code);
$$;

create or replace function public.oura_trip_record(
  p_code text,
  p_origin text,
  p_destination text,
  p_started_at timestamptz,
  p_ended_at timestamptz,
  p_legs jsonb,
  p_path jsonb,
  p_points integer,
  p_helped integer
)
returns void
language sql
security definer set search_path = public
as $$
  insert into public.oura_account_trips
    (card_code, origin, destination, started_at, ended_at, legs, path, points, travellers_helped)
  select public.oura_code(p_code), p_origin, p_destination, p_started_at, p_ended_at,
         coalesce(p_legs, '[]'::jsonb), coalesce(p_path, '[]'::jsonb),
         coalesce(p_points, 0), coalesce(p_helped, 0)
   where exists (select 1 from public.oura_accounts where card_code = public.oura_code(p_code));
$$;

create or replace function public.oura_trips_list(p_code text, p_limit integer default 60)
returns setof public.oura_account_trips
language sql
stable
security definer set search_path = public
as $$
  select *
    from public.oura_account_trips
   where card_code = public.oura_code(p_code)
   order by created_at desc
   limit least(greatest(coalesce(p_limit, 60), 1), 500);
$$;

grant execute on function public.oura_account_get(text) to anon, authenticated;
grant execute on function public.oura_account_create(text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.oura_account_update(text, jsonb) to anon, authenticated;
grant execute on function public.oura_pseudo_free(text, text) to anon, authenticated;
grant execute on function public.credit_oura_account(text, integer, integer, integer) to anon, authenticated;
grant execute on function public.oura_trip_record(text, text, text, timestamptz, timestamptz, jsonb, jsonb, integer, integer) to anon, authenticated;
grant execute on function public.oura_trips_list(text, integer) to anon, authenticated;

create or replace function public.oura_data_verify(p_code text, p_last_name text, p_birth_date date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  holder public.oura_holders;
begin
  select * into holder from public.oura_holders where card_code = public.oura_code(p_code);
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'unknown-card');
  end if;
  if holder.last_name is null and holder.birth_date is null then
    return jsonb_build_object('ok', false, 'reason', 'no-reference');
  end if;
  if holder.last_name is not null
     and (public.oura_name_key(holder.last_name) = '' or public.oura_name_key(holder.last_name) <> public.oura_name_key(p_last_name)) then
    return jsonb_build_object('ok', false, 'reason', 'name-mismatch');
  end if;
  if holder.birth_date is not null and (p_birth_date is null or holder.birth_date <> p_birth_date) then
    return jsonb_build_object('ok', false, 'reason', 'birth-date-mismatch');
  end if;
  return jsonb_build_object('ok', true, 'holder', to_jsonb(holder));
end;
$$;

create or replace function public.oura_data_inventory(p_code text, p_last_name text, p_birth_date date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  gate jsonb;
  code text := public.oura_code(p_code);
begin
  gate := public.oura_data_verify(p_code, p_last_name, p_birth_date);
  if not (gate->>'ok')::boolean then
    return gate;
  end if;
  return jsonb_build_object(
    'ok', true,
    'holder', gate->'holder',
    'devices', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'device_id', device_id, 'created_at', created_at) order by created_at)
        from public.oura_cards where card_code = code), '[]'::jsonb),
    'account', (
      select jsonb_build_object(
        'pseudo', pseudo, 'avatar_emoji', avatar_emoji, 'points', points, 'trips', trips,
        'travellers_helped', travellers_helped, 'created_at', created_at)
        from public.oura_accounts where card_code = code),
    'trips', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'origin', origin, 'destination', destination,
        'started_at', started_at, 'ended_at', ended_at,
        'points', points, 'travellers_helped', travellers_helped,
        'leg_count', jsonb_array_length(legs), 'path_points', jsonb_array_length(path),
        'created_at', created_at) order by created_at desc)
        from public.oura_account_trips where card_code = code), '[]'::jsonb),
    'notifications', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'title', title, 'body', body, 'kind', kind, 'created_at', created_at)
        order by created_at desc)
        from public.oura_notifications where card_code = code), '[]'::jsonb)
  );
end;
$$;

create or replace function public.oura_data_erase(
  p_code text,
  p_last_name text,
  p_birth_date date,
  p_categories text[],
  p_reference text,
  p_reason text,
  p_comment text
)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  gate jsonb;
  code text := public.oura_code(p_code);
  removed jsonb := '{}'::jsonb;
  failed text[] := '{}';
  n integer;
  photo text;
begin
  gate := public.oura_data_verify(p_code, p_last_name, p_birth_date);
  if not (gate->>'ok')::boolean then
    return gate;
  end if;

  insert into public.data_deletion_requests (reference, card_code, categories, reason, comment)
  values (p_reference, code, to_jsonb(p_categories), p_reason, nullif(trim(coalesce(p_comment, '')), ''));

  if 'trips' = any (p_categories) then
    begin
      delete from public.oura_account_trips where card_code = code;
      get diagnostics n = row_count;
      removed := removed || jsonb_build_object('trips', n);
    exception when others then
      failed := failed || 'trips';
    end;
  end if;

  if 'account' = any (p_categories) then
    begin
      delete from public.oura_accounts where card_code = code;
      get diagnostics n = row_count;
      removed := removed || jsonb_build_object('account', n);
    exception when others then
      failed := failed || 'account';
    end;
  end if;

  if 'notifications' = any (p_categories) then
    begin
      delete from public.oura_notifications where card_code = code;
      get diagnostics n = row_count;
      removed := removed || jsonb_build_object('notifications', n);
    exception when others then
      failed := failed || 'notifications';
    end;
  end if;

  if 'devices' = any (p_categories) then
    begin
      delete from public.oura_cards where card_code = code;
      get diagnostics n = row_count;
      removed := removed || jsonb_build_object('devices', n);
    exception when others then
      failed := failed || 'devices';
    end;
  end if;

  if 'identity' = any (p_categories) then
    begin
      select photo_path into photo from public.oura_holders where card_code = code;
      if photo is not null then
        delete from storage.objects where bucket_id = 'oura-photos' and name = photo;
      end if;
      delete from public.oura_holders where card_code = code;
      get diagnostics n = row_count;
      removed := removed || jsonb_build_object('identity', n);
    exception when others then
      failed := failed || 'identity';
    end;
  end if;

  return jsonb_build_object('ok', true, 'removed', removed, 'failed', to_jsonb(failed));
end;
$$;

grant execute on function public.oura_data_verify(text, text, date) to anon, authenticated;
grant execute on function public.oura_data_inventory(text, text, date) to anon, authenticated;
grant execute on function public.oura_data_erase(text, text, date, text[], text, text, text) to anon, authenticated;

create or replace function public.crm_oura_holders_list(p_actor_id uuid)
returns setof public.oura_holders
language plpgsql
stable
security definer set search_path = public
as $$
begin
  perform public.crm_assert_staff(p_actor_id);
  return query
    select * from public.oura_holders order by created_at desc limit 2000;
end;
$$;

create or replace function public.crm_oura_links_list(p_actor_id uuid)
returns table (card_code text, device_id text, created_at timestamptz)
language plpgsql
stable
security definer set search_path = public
as $$
begin
  perform public.crm_assert_staff(p_actor_id);
  return query
    select c.card_code, c.device_id, c.created_at from public.oura_cards c;
end;
$$;

create or replace function public.crm_oura_holder_save(p_actor_id uuid, p_code text, p_patch jsonb)
returns setof public.oura_holders
language plpgsql
security definer set search_path = public
as $$
declare
  code text := public.oura_code(p_code);
begin
  perform public.crm_assert_staff(p_actor_id);

  insert into public.oura_holders (card_code) values (code)
  on conflict (card_code) do nothing;

  return query
    update public.oura_holders h set
      first_name = case when p_patch ? 'first_name' then p_patch->>'first_name' else h.first_name end,
      last_name = case when p_patch ? 'last_name' then p_patch->>'last_name' else h.last_name end,
      birth_date = case when p_patch ? 'birth_date' then (p_patch->>'birth_date')::date else h.birth_date end,
      expires_at = case when p_patch ? 'expires_at' then (p_patch->>'expires_at')::timestamptz else h.expires_at end,
      contract_label = case when p_patch ? 'contract_label' then p_patch->>'contract_label' else h.contract_label end,
      contract_starting_at = case when p_patch ? 'contract_starting_at' then (p_patch->>'contract_starting_at')::timestamptz else h.contract_starting_at end,
      contract_ending_at = case when p_patch ? 'contract_ending_at' then (p_patch->>'contract_ending_at')::timestamptz else h.contract_ending_at end,
      network_label = case when p_patch ? 'network_label' then p_patch->>'network_label' else h.network_label end,
      photo_path = case when p_patch ? 'photo_path' then p_patch->>'photo_path' else h.photo_path end,
      is_expired = case when p_patch ? 'is_expired' then coalesce((p_patch->>'is_expired')::boolean, false) else h.is_expired end,
      is_blacklisted = case when p_patch ? 'is_blacklisted' then coalesce((p_patch->>'is_blacklisted')::boolean, false) else h.is_blacklisted end,
      is_locked = case when p_patch ? 'is_locked' then coalesce((p_patch->>'is_locked')::boolean, false) else h.is_locked end,
      is_invalid = case when p_patch ? 'is_invalid' then coalesce((p_patch->>'is_invalid')::boolean, false) else h.is_invalid end,
      is_test = case when p_patch ? 'is_test' then coalesce((p_patch->>'is_test')::boolean, false) else h.is_test end,
      is_disabled = case when p_patch ? 'is_disabled' then coalesce((p_patch->>'is_disabled')::boolean, false) else h.is_disabled end
    where h.card_code = code
    returning h.*;
end;
$$;

create or replace function public.crm_oura_holder_delete(p_actor_id uuid, p_code text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.crm_assert_staff(p_actor_id);
  delete from public.oura_holders where card_code = public.oura_code(p_code);
end;
$$;

create or replace function public.crm_oura_notifications_list(p_actor_id uuid, p_code text, p_limit integer default 50)
returns setof public.oura_notifications
language plpgsql
stable
security definer set search_path = public
as $$
begin
  perform public.crm_assert_staff(p_actor_id);
  return query
    select * from public.oura_notifications
     where card_code = public.oura_code(p_code)
     order by created_at desc
     limit least(greatest(coalesce(p_limit, 50), 1), 500);
end;
$$;

create or replace function public.crm_oura_notify(
  p_actor_id uuid,
  p_codes text[],
  p_title text,
  p_body text,
  p_links jsonb default '[]'::jsonb
)
returns integer
language plpgsql
security definer set search_path = public
as $$
declare
  n integer;
begin
  perform public.crm_assert_staff(p_actor_id);
  insert into public.oura_notifications (card_code, title, body, links, kind)
  select distinct public.oura_code(c), trim(p_title), nullif(trim(coalesce(p_body, '')), ''),
         coalesce(p_links, '[]'::jsonb), 'message'
    from unnest(p_codes) as c
   where exists (select 1 from public.oura_holders where card_code = public.oura_code(c));
  get diagnostics n = row_count;
  return n;
end;
$$;

create or replace function public.crm_oura_notification_delete(p_actor_id uuid, p_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.crm_assert_staff(p_actor_id);
  delete from public.oura_notifications where id = p_id;
end;
$$;

create or replace function public.crm_oura_photo_remove_if_orphan(p_actor_id uuid, p_path text, p_except_code text)
returns boolean
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.crm_assert_staff(p_actor_id);
  if p_path is null or exists (
    select 1 from public.oura_holders
     where photo_path = p_path and card_code <> public.oura_code(p_except_code)
  ) then
    return false;
  end if;
  delete from storage.objects where bucket_id = 'oura-photos' and name = p_path;
  return true;
end;
$$;

grant execute on function public.crm_oura_holders_list(uuid) to anon, authenticated;
grant execute on function public.crm_oura_links_list(uuid) to anon, authenticated;
grant execute on function public.crm_oura_holder_save(uuid, text, jsonb) to anon, authenticated;
grant execute on function public.crm_oura_holder_delete(uuid, text) to anon, authenticated;
grant execute on function public.crm_oura_notifications_list(uuid, text, integer) to anon, authenticated;
grant execute on function public.crm_oura_notify(uuid, text[], text, text, jsonb) to anon, authenticated;
grant execute on function public.crm_oura_notification_delete(uuid, uuid) to anon, authenticated;
grant execute on function public.crm_oura_photo_remove_if_orphan(uuid, text, text) to anon, authenticated;
