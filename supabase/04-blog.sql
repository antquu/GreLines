do $$
begin
  if to_regclass('public.request_hits') is not null then
    raise exception 'this base already runs 18-security-2026-10.sql: running this older file again would reopen access';
  end if;
end;
$$;

create table if not exists public.blog_posts (
  id uuid primary key default gen_random_uuid(),

  slug text not null,
  lang text not null default 'fr' check (lang in ('fr', 'en')),

  theme text not null default 'Produit',
  kind text not null default 'Annonce',

  title text not null,
  excerpt text,

  hero_url text,
  hero_alt text,

  body jsonb not null default '[]'::jsonb,

  published_at timestamptz,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists blog_posts_slug_lang_idx
  on public.blog_posts (slug, lang);

create index if not exists blog_posts_published_idx
  on public.blog_posts (lang, published_at desc);

alter table public.blog_posts enable row level security;

drop policy if exists blog_posts_read_published on public.blog_posts;
create policy blog_posts_read_published on public.blog_posts
  for select using (published_at is not null and published_at <= now());

create or replace function public.touch_blog_post()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists blog_posts_touch on public.blog_posts;
create trigger blog_posts_touch
  before update on public.blog_posts
  for each row execute function public.touch_blog_post();

revoke insert, update, delete on public.blog_posts from anon, authenticated;

create or replace function public.crm_assert_can_write_blog(p_actor_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  actor_role text;
begin
  select role into actor_role from public.crm_users where id = p_actor_id;
  if actor_role is null then
    raise exception 'Compte demandeur inconnu.' using errcode = '42501';
  end if;
  if actor_role not in ('superadmin', 'admin', 'editor') then
    raise exception 'Droits insuffisants pour écrire au blog.' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.crm_blog_save(
  p_actor_id uuid,
  p_id uuid,
  p_slug text,
  p_lang text,
  p_theme text,
  p_kind text,
  p_title text,
  p_excerpt text,
  p_hero_url text,
  p_hero_alt text,
  p_body jsonb,
  p_published_at timestamptz
)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  saved uuid;
begin
  perform public.crm_assert_can_write_blog(p_actor_id);

  if p_id is null then
    insert into public.blog_posts
      (slug, lang, theme, kind, title, excerpt, hero_url, hero_alt, body, published_at)
    values
      (p_slug, p_lang, p_theme, p_kind, p_title, p_excerpt, p_hero_url, p_hero_alt,
       coalesce(p_body, '[]'::jsonb), p_published_at)
    returning id into saved;
  else
    update public.blog_posts set
      slug = p_slug,
      lang = p_lang,
      theme = p_theme,
      kind = p_kind,
      title = p_title,
      excerpt = p_excerpt,
      hero_url = p_hero_url,
      hero_alt = p_hero_alt,
      body = coalesce(p_body, '[]'::jsonb),
      published_at = p_published_at
    where id = p_id
    returning id into saved;
  end if;

  return saved;
end;
$$;

create or replace function public.crm_blog_list(p_actor_id uuid)
returns setof public.blog_posts
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.crm_assert_can_write_blog(p_actor_id);
  return query
    select * from public.blog_posts
    order by coalesce(published_at, updated_at) desc;
end;
$$;

create or replace function public.crm_blog_delete(p_actor_id uuid, p_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  perform public.crm_assert_can_write_blog(p_actor_id);
  delete from public.blog_posts where id = p_id;
end;
$$;

insert into storage.buckets (id, name, public)
values ('blog', 'blog', true)
on conflict (id) do update set public = true;

drop policy if exists blog_images_read on storage.objects;
create policy blog_images_read on storage.objects
  for select using (bucket_id = 'blog');

drop policy if exists blog_images_write on storage.objects;
create policy blog_images_write on storage.objects
  for insert with check (bucket_id = 'blog');

alter table public.blog_posts drop constraint if exists blog_posts_lang_check;
alter table public.blog_posts
  add constraint blog_posts_lang_check check (lang in ('fr', 'en', 'both'));

alter table public.blog_posts add column if not exists square_url text;
alter table public.blog_posts add column if not exists square_alt text;

drop function if exists public.crm_blog_save(uuid, uuid, text, text, text, text, text, text, text, text, jsonb, timestamptz);

create or replace function public.crm_blog_save(
  p_actor_id uuid,
  p_id uuid,
  p_slug text,
  p_lang text,
  p_theme text,
  p_kind text,
  p_title text,
  p_excerpt text,
  p_hero_url text,
  p_hero_alt text,
  p_square_url text,
  p_square_alt text,
  p_body jsonb,
  p_published_at timestamptz
)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  saved uuid;
begin
  perform public.crm_assert_can_write_blog(p_actor_id);

  if p_id is null then
    insert into public.blog_posts
      (slug, lang, theme, kind, title, excerpt, hero_url, hero_alt,
       square_url, square_alt, body, published_at)
    values
      (p_slug, p_lang, p_theme, p_kind, p_title, p_excerpt, p_hero_url, p_hero_alt,
       p_square_url, p_square_alt, coalesce(p_body, '[]'::jsonb), p_published_at)
    returning id into saved;
  else
    update public.blog_posts set
      slug = p_slug,
      lang = p_lang,
      theme = p_theme,
      kind = p_kind,
      title = p_title,
      excerpt = p_excerpt,
      hero_url = p_hero_url,
      hero_alt = p_hero_alt,
      square_url = p_square_url,
      square_alt = p_square_alt,
      body = coalesce(p_body, '[]'::jsonb),
      published_at = p_published_at
    where id = p_id
    returning id into saved;
  end if;

  return saved;
end;
$$;

create or replace function public.crm_blog_save(
  p_actor_id uuid,
  p_id uuid,
  p_slug text,
  p_lang text,
  p_theme text,
  p_kind text,
  p_title text,
  p_excerpt text,
  p_hero_url text,
  p_hero_alt text,
  p_body jsonb,
  p_published_at timestamptz,
  p_square_url text default null,
  p_square_alt text default null
)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  saved uuid;
begin
  perform public.crm_assert_can_write_blog(p_actor_id);

  if p_id is null then
    insert into public.blog_posts
      (slug, lang, theme, kind, title, excerpt, hero_url, hero_alt,
       square_url, square_alt, body, published_at)
    values
      (p_slug, p_lang, p_theme, p_kind, p_title, p_excerpt, p_hero_url, p_hero_alt,
       p_square_url, p_square_alt, coalesce(p_body, '[]'::jsonb), p_published_at)
    returning id into saved;
  else
    update public.blog_posts set
      slug = p_slug,
      lang = p_lang,
      theme = p_theme,
      kind = p_kind,
      title = p_title,
      excerpt = p_excerpt,
      hero_url = p_hero_url,
      hero_alt = p_hero_alt,
      square_url = p_square_url,
      square_alt = p_square_alt,
      body = coalesce(p_body, '[]'::jsonb),
      published_at = p_published_at
    where id = p_id
    returning id into saved;
  end if;

  return saved;
end;
$$;

drop function if exists public.crm_blog_save(
  uuid, uuid, text, text, text, text, text, text, text, text, text, text, jsonb, timestamptz
);

notify pgrst, 'reload schema';
