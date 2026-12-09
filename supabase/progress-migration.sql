-- ============================================================================
-- STEP 3 OF 3 — PER-TRAINEE PROGRESS
-- Run after supabase/schema.sql (which creates portal_admins and
-- is_portal_admin) and supabase/trainee-auth-migration.sql.
--
-- Safe to re-run: the table, index, policies and grants are all idempotent.
-- It records which lessons each trainee has opened, so progress follows the
-- account instead of the browser. The trainee's email is not copied here: the
-- admin panel joins these ids against the account list instead.
-- ============================================================================

create table if not exists public.lesson_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  video_id uuid not null references public.training_videos(id) on delete cascade,
  watched_at timestamptz not null default now(),
  primary key (user_id, video_id)
);

create index if not exists lesson_progress_video_id_idx
  on public.lesson_progress (video_id);

alter table public.lesson_progress enable row level security;

-- One policy covers the trainee's own rows: the page upserts on every open.
drop policy if exists "Trainees manage their own progress" on public.lesson_progress;
create policy "Trainees manage their own progress"
on public.lesson_progress for all
to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

-- Administrators read the whole table for the completion view. They still
-- cannot write another trainee's progress.
drop policy if exists "Admins read all progress" on public.lesson_progress;
create policy "Admins read all progress"
on public.lesson_progress for select
to authenticated
using (public.is_portal_admin());

grant select, insert, update on public.lesson_progress to authenticated;
