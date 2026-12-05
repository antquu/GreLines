
alter table public.popups add column if not exists target_network text;
alter table public.popups add column if not exists target_lines jsonb not null default '[]'::jsonb;
alter table public.popups add column if not exists target_category text;

comment on column public.popups.target_network is
  'Code du réseau visé (SEM, TCL, STAN…). Vide : tout le monde.';
comment on column public.popups.target_lines is
  'Lignes touchées : [{ id, short, color, textColor, family, name }].';
comment on column public.popups.target_category is
  'Catégorie choisie en bloc (tram, chrono, proximo…), pour mémoire.';
