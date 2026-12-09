-- ============================================================================
-- STEP 2 OF 3 — REGISTER THE ADMINISTRATOR
-- Run after supabase/schema.sql.
--
-- This file used to create portal_admins and its policies. Those now live in
-- schema.sql, so there is one definition of who may write and no chance of the
-- two files disagreeing. What is left is the one-time step that makes your own
-- account an administrator. Nothing in the browser can do this, by design.
--
-- Replace the address below with the account you created in
-- Supabase > Authentication > Users, then run the whole file.
-- ============================================================================

insert into public.portal_admins (user_id)
select id
from auth.users
where email = 'your-admin-email@example.com'
on conflict (user_id) do nothing;

-- Verify: this must return exactly your row. If it returns nothing, the email
-- does not match any account — check Authentication > Users.
select a.user_id, u.email, a.created_at
from public.portal_admins a
join auth.users u on u.id = a.user_id;

-- The insert above is idempotent: running this file again changes nothing.
--
-- Later, add or remove an administrator here rather than in the app. Keep at
-- least one row, or writing to the library becomes impossible:
--
-- insert into public.portal_admins (user_id)
-- select id from auth.users where email = 'second-admin@example.com'
-- on conflict (user_id) do nothing;
--
-- delete from public.portal_admins
-- where user_id = (select id from auth.users where email = 'old-admin@example.com');
