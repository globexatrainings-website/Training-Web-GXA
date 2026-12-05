-- Run this entire script in Supabase Dashboard > SQL Editor.
create extension if not exists "pgcrypto";

create table if not exists public.training_videos (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  part_number integer not null check (part_number between 1 and 10),
  country text,
  visa_type text,
  video_url text not null,
  thumbnail_url text not null,
  created_at timestamptz not null default now()
);

-- Country and visa type filter the trainee library. Tables created before these
-- columns existed are repaired here.
alter table public.training_videos
  add column if not exists country text,
  add column if not exists visa_type text;

alter table public.training_videos enable row level security;

drop policy if exists "Anyone can view training videos" on public.training_videos;
create policy "Anyone can view training videos"
on public.training_videos for select
to anon, authenticated
using (true);

drop policy if exists "Authenticated admins can add videos" on public.training_videos;
create policy "Authenticated admins can add videos"
on public.training_videos for insert
to authenticated
with check (true);

drop policy if exists "Authenticated admins can edit videos" on public.training_videos;
create policy "Authenticated admins can edit videos"
on public.training_videos for update
to authenticated
using (true)
with check (true);

drop policy if exists "Authenticated admins can delete videos" on public.training_videos;
create policy "Authenticated admins can delete videos"
on public.training_videos for delete
to authenticated
using (true);

-- Quiz results recorded by trainees from the lesson quiz panel.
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

alter table public.quiz_results enable row level security;

-- Trainees may only record a result under their own account.
drop policy if exists "Signed-in trainees can record quiz results" on public.quiz_results;
create policy "Signed-in trainees can record quiz results"
on public.quiz_results for insert
to authenticated
with check (user_id = auth.uid());

-- Trainees may only read their own results. Admins read them with the service role.
drop policy if exists "Trainees can view their own quiz results" on public.quiz_results;
create policy "Trainees can view their own quiz results"
on public.quiz_results for select
to authenticated
using (user_id = auth.uid());

grant select, insert on public.quiz_results to authenticated;

-- Quiz questions built by the administrator when a lesson is added.
create table if not exists public.lesson_quizzes (
  video_id uuid primary key references public.training_videos(id) on delete cascade,
  questions jsonb not null default '[]'::jsonb,
  transcript text,
  created_at timestamptz not null default now()
);

-- The transcript is kept so a quiz can be rebuilt without pasting it again.
-- Tables created before this column existed are repaired here.
alter table public.lesson_quizzes add column if not exists transcript text;

alter table public.lesson_quizzes enable row level security;

-- Signed-in trainees read the questions. Writes are limited to admins in trainee-auth-migration.sql.
drop policy if exists "Signed-in trainees can view lesson quizzes" on public.lesson_quizzes;
create policy "Signed-in trainees can view lesson quizzes"
on public.lesson_quizzes for select
to authenticated
using (true);

drop policy if exists "Authenticated users can save lesson quizzes" on public.lesson_quizzes;
create policy "Authenticated users can save lesson quizzes"
on public.lesson_quizzes for insert
to authenticated
with check (true);

drop policy if exists "Authenticated users can update lesson quizzes" on public.lesson_quizzes;
create policy "Authenticated users can update lesson quizzes"
on public.lesson_quizzes for update
to authenticated
using (true)
with check (true);

grant select, insert, update on public.lesson_quizzes to authenticated;

-- IMPORTANT:
-- In Supabase Authentication settings, disable public sign-ups.
-- Create your admin user manually in Authentication > Users.
-- Only that admin account should be able to sign in to /admin.
