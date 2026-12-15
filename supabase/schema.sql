-- Optional: run once in the Supabase SQL editor if you want the database sync.
-- The sync writes with the service role key, which bypasses row level security.

create table if not exists public.lessons (
  lesson_id        text primary key,
  stage_id         text not null,
  section_id       text not null,
  video_id         text not null,
  title            text not null,
  position         integer not null default 0,
  duration_seconds integer,
  updated_at       timestamptz not null default now()
);

create index if not exists lessons_stage_id_idx on public.lessons (stage_id);

alter table public.lessons enable row level security;

-- No policies are added on purpose: the anon key can neither read nor write
-- this table. Add a select policy only if a browser client needs it, for
-- example:
--
-- create policy "lessons are readable by signed in users"
--   on public.lessons for select
--   to authenticated
--   using (true);
