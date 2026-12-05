
alter table public.trip_surveys
  add column if not exists answered_at timestamptz;

alter table public.trip_surveys
  add column if not exists journey jsonb not null default '[]'::jsonb;

create index if not exists trip_surveys_line_answered_idx
  on public.trip_surveys (line_id, answered_at desc);
