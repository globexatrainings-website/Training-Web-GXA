# Database setup

Run these files in the Supabase Dashboard → SQL Editor, in this order. Every
file is idempotent: running one again changes nothing and never weakens a
policy.

| Order | File | What it does |
| --- | --- | --- |
| 1 | `schema.sql` | Tables, columns, indexes, the `is_portal_admin()` helper and every row-level security policy. Write access is limited to the accounts listed in `portal_admins`. |
| 2 | `trainee-auth-migration.sql` | Registers your own account as an administrator. Edit the email address in it first — nothing in the browser can grant this. |
| 3 | `progress-migration.sql` | `lesson_progress`, used by the trainee page and the admin completion view. |

## Re-running

`schema.sql` is the single source of truth for the schema and is safe to run
again at any time, for example after pulling new code. It drops each policy by
name before recreating it, including the older permissive
"any signed-in user can write" policies, so those cannot come back.

If `schema.sql` is re-run on a project with no administrator row, the library
becomes read-only until step 2 is run again. That is the intended failure:
locked rather than open.

## After setup

- Supabase → Authentication: turn off public sign-ups.
- Add `SUPABASE_SERVICE_ROLE_KEY` to the hosting environment so `/admin` can
  invite, reset and revoke trainee accounts. It is server-only; never prefix it
  with `NEXT_PUBLIC_`.
