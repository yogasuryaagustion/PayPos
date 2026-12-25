-- Require a password change after an admin creates an account or resets its password.

alter table public.profiles
  add column if not exists must_change_password boolean not null default false;

comment on column public.profiles.must_change_password is
  'When true, the user must change their password before using the app.';

-- Signed-in users may only update full_name and avatar_url (see 0001).
-- This column is changed only by server actions through the service role.
revoke update (must_change_password) on public.profiles from authenticated;
revoke update (must_change_password) on public.profiles from anon;
