-- ============================================================================
-- STEP 1 OF 3 — SCHEMA
-- Run first, in Supabase Dashboard > SQL Editor.
--
-- Safe to re-run at any time: every statement is idempotent, and re-running
-- always ends with write access limited to the accounts listed in
-- public.portal_admins. The earlier permissive policies ("any signed-in user
-- can add/edit/delete") are dropped by name, so they cannot come back.
--
-- Full order:
--   1. supabase/schema.sql                  tables, helper, policies (this file)
--   2. supabase/trainee-auth-migration.sql  register your administrator
--   3. supabase/progress-migration.sql      per-trainee lesson progress
-- ============================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.training_videos (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  part_number integer not null check (part_number between 1 and 10),
  pipeline text not null default 'common'
    check (pipeline in ('hr', 'finance', 'visa', 'marketing', 'sales', 'common')),
  country text,
  visa_type text,
  video_url text not null,
  thumbnail_url text not null,
  created_at timestamptz not null default now()
);

-- Country and visa type filter the trainee library. Tables created before
-- these columns existed are repaired here.
alter table public.training_videos
  add column if not exists country text,
  add column if not exists visa_type text;

-- Training pipelines: HR, Finance, Visa, Marketing, Sales and Common for all.
-- Lessons created before this column existed, or tagged with an unknown
-- pipeline, become common so every team keeps seeing them.
alter table public.training_videos
  add column if not exists pipeline text not null default 'common';

alter table public.training_videos
  alter column pipeline set default 'common';

alter table public.training_videos
  drop constraint if exists training_videos_pipeline_check;

update public.training_videos
  set pipeline = 'common'
  where pipeline is null
    or pipeline not in ('hr', 'finance', 'visa', 'marketing', 'sales', 'common');

alter table public.training_videos
  add constraint training_videos_pipeline_check
  check (pipeline in ('hr', 'finance', 'visa', 'marketing', 'sales', 'common'));

-- Optional display order inside a part. Lessons with a position sort first,
-- then by created_at, so re-adding a lesson no longer moves it to the end.
alter table public.training_videos add column if not exists position integer;

-- Being listed here is the only way to write the library. Your own row is
-- added in step 2; the browser can never grant it.
create table if not exists public.portal_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.lesson_quizzes (
  video_id uuid primary key references public.training_videos(id) on delete cascade,
  questions jsonb not null default '[]'::jsonb,
  transcript text,
  created_at timestamptz not null default now()
);

-- The transcript is kept so a quiz can be rebuilt without pasting it again.
alter table public.lesson_quizzes add column if not exists transcript text;

-- Transcript search. The expression matches the to_tsvector() call PostgREST
-- generates for .textSearch(), so this index is actually used.
create index if not exists lesson_quizzes_transcript_idx
  on public.lesson_quizzes using gin (to_tsvector('english', transcript));

create table if not exists public.quiz_results (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.training_videos(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  trainee_name text not null,
  score integer not null check (score >= 0),
  total_questions integer not null check (total_questions > 0),
  answers jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Heals tables created before user_id existed.
alter table public.quiz_results
  add column if not exists user_id uuid default auth.uid() references auth.users(id) on delete cascade;

create index if not exists quiz_results_video_id_idx on public.quiz_results (video_id);

-- ---------------------------------------------------------------------------
-- Administrator check used by every write policy
-- ---------------------------------------------------------------------------

-- SECURITY DEFINER so the lookup is not itself filtered by the portal_admins
-- row-level policy, and so one function (not one subquery per policy) is the
-- single definition of "administrator".
create or replace function public.is_portal_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.portal_admins where user_id = auth.uid()
  );
$$;

revoke all on function public.is_portal_admin() from public;
grant execute on function public.is_portal_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- Transcript search used by the trainee library
-- ---------------------------------------------------------------------------

-- Returns the matching lesson and a short excerpt, never the transcript
-- itself. It reads lesson_quizzes as its owner because that table is closed to
-- trainees (see the policy below).
create or replace function public.search_lessons(q text)
returns table (video_id uuid, snippet text)
language sql
stable
security definer
set search_path = public
as $$
  select
    lq.video_id,
    ts_headline(
      'english',
      lq.transcript,
      websearch_to_tsquery('english', q),
      'MaxFragments=1,MaxWords=20,MinWords=8,StartSel=,StopSel='
    )
  from public.lesson_quizzes lq
  where length(trim(coalesce(q, ''))) >= 3
    and to_tsvector('english', lq.transcript) @@ websearch_to_tsquery('english', q)
  order by ts_rank(
    to_tsvector('english', lq.transcript),
    websearch_to_tsquery('english', q)
  ) desc
  limit 25;
$$;

revoke all on function public.search_lessons(text) from public;
grant execute on function public.search_lessons(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table public.training_videos enable row level security;
alter table public.portal_admins enable row level security;
alter table public.lesson_quizzes enable row level security;
alter table public.quiz_results enable row level security;

-- training_videos: trainees read the library, only administrators write it.
-- Every policy name this project has ever shipped is dropped first, so a
-- re-run removes the permissive ones instead of layering on top of them.
drop policy if exists "Anyone can view training videos" on public.training_videos;
drop policy if exists "Signed-in trainees can view training videos" on public.training_videos;
drop policy if exists "Authenticated admins can add videos" on public.training_videos;
drop policy if exists "Authenticated admins can edit videos" on public.training_videos;
drop policy if exists "Authenticated admins can delete videos" on public.training_videos;
drop policy if exists "Only portal admins can add videos" on public.training_videos;
drop policy if exists "Only portal admins can edit videos" on public.training_videos;
drop policy if exists "Only portal admins can delete videos" on public.training_videos;

create policy "Signed-in trainees can view training videos"
on public.training_videos for select
to authenticated
using (true);

create policy "Only portal admins can add videos"
on public.training_videos for insert
to authenticated
with check (public.is_portal_admin());

create policy "Only portal admins can edit videos"
on public.training_videos for update
to authenticated
using (public.is_portal_admin())
with check (public.is_portal_admin());

create policy "Only portal admins can delete videos"
on public.training_videos for delete
to authenticated
using (public.is_portal_admin());

-- portal_admins: an administrator may read their own row. There is no insert,
-- update or delete policy, so only the SQL editor and the service role can
-- change the list.
drop policy if exists "Admins can view own admin record" on public.portal_admins;
create policy "Admins can view own admin record"
on public.portal_admins for select
to authenticated
using (user_id = auth.uid());

-- lesson_quizzes: trainees read the questions, only administrators write them.
drop policy if exists "Signed-in trainees can view lesson quizzes" on public.lesson_quizzes;
drop policy if exists "Authenticated users can save lesson quizzes" on public.lesson_quizzes;
drop policy if exists "Authenticated users can update lesson quizzes" on public.lesson_quizzes;
drop policy if exists "Only portal admins can save lesson quizzes" on public.lesson_quizzes;
drop policy if exists "Only portal admins can read lesson quizzes" on public.lesson_quizzes;
drop policy if exists "Only portal admins can update lesson quizzes" on public.lesson_quizzes;

-- Questions carry correctIndex. Trainees never read this table directly: they
-- receive sanitised questions from /api/quiz/attempt and are graded there.
create policy "Only portal admins can read lesson quizzes"
on public.lesson_quizzes for select
to authenticated
using (public.is_portal_admin());

create policy "Only portal admins can save lesson quizzes"
on public.lesson_quizzes for insert
to authenticated
with check (public.is_portal_admin());

create policy "Only portal admins can update lesson quizzes"
on public.lesson_quizzes for update
to authenticated
using (public.is_portal_admin())
with check (public.is_portal_admin());

-- quiz_results: attempts are written by the grading route with the service
-- role. A trainee may read their own, but no browser can insert a score.
drop policy if exists "Signed-in trainees can record quiz results" on public.quiz_results;
drop policy if exists "Trainees can view their own quiz results" on public.quiz_results;

create policy "Trainees can view their own quiz results"
on public.quiz_results for select
to authenticated
using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Grants (row level security still decides which rows)
-- ---------------------------------------------------------------------------

grant select on public.training_videos to authenticated;
grant insert, update, delete on public.training_videos to authenticated;

grant select on public.portal_admins to authenticated;

grant select, insert, update on public.lesson_quizzes to authenticated;

grant select on public.quiz_results to authenticated;

-- ---------------------------------------------------------------------------
-- After this file
-- ---------------------------------------------------------------------------

-- 1. Supabase > Authentication: disable public sign-ups. Accounts are created
--    from /admin (invitation) or by hand in Authentication > Users.
-- 2. Run step 2 to register your own account as the first administrator.
--    Until then the library is read-only: locked rather than open.
