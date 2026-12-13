-- MedLink: sign up with approval + admin workspace. Sample data only.
-- Idempotent: safe to run more than once in the Supabase SQL editor.
--
-- Sign up model:
--   patient       -> profile status 'active' immediately, own patients row.
--   doctor / lab  -> profile status 'pending' until an admin approves.
--                    Approval creates the doctors row (profile_id link) or
--                    the labs row (profiles.lab_id link) and flips status.
--   admin         -> never self-service. Seed manually, see README/report:
--                    create the auth user, then insert a profiles row with
--                    role 'admin' (status defaults to 'active').
-- The signup insert policies below enforce the status per role in Postgres,
-- so a client cannot register itself as an active doctor/lab or as admin.

-- 1) Approval status on profiles. Existing rows default to 'active'.
alter table public.profiles
  add column if not exists status text not null default 'active';
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_status_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_status_check
      check (status in ('active', 'pending', 'rejected'));
  end if;
end $$;

-- 2) Admin check. Security definer so policies can read profiles without
--    recursing into profiles RLS. Only an ACTIVE admin counts.
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as
$$ select exists (
     select 1 from public.profiles
     where id = auth.uid() and role = 'admin' and status = 'active'
   ) $$;
grant execute on function public.is_admin() to authenticated;

-- 3) Sign up: a signed-in user may create only their own profile row,
--    never as admin, with the status fixed by role.
drop policy if exists profiles_insert_own_signup on public.profiles;
create policy profiles_insert_own_signup on public.profiles for insert
  with check (
    id = auth.uid()
    and (
      (role = 'patient' and status = 'active')
      or (role in ('doctor', 'lab') and status = 'pending')
    )
  );

-- 4) Sign up: a patient may create only their own patients row, and only
--    once their patient profile exists and is active.
drop policy if exists patients_insert_own_signup on public.patients;
create policy patients_insert_own_signup on public.patients for insert
  with check (
    profile_id = auth.uid()
    and exists (
      select 1 from public.profiles
      where id = auth.uid() and role = 'patient' and status = 'active'
    )
  );

-- 5) Admin read access to every table (overview counts, users, activity).
--    These are additional permissive policies; existing role policies and
--    their restrictions for doctor/lab/patient are unchanged.
do $$
declare t text;
begin
  foreach t in array array[
    'profiles', 'patients', 'doctors', 'clinics', 'labs', 'consents',
    'visits', 'prescriptions', 'lab_requests', 'lab_results', 'shares',
    'access_log', 'audit_log'
  ] loop
    execute format('drop policy if exists %I on public.%I', t || '_admin_select', t);
    execute format(
      'create policy %I on public.%I for select using (public.is_admin())',
      t || '_admin_select', t);
  end loop;
end $$;

-- 6) Admin writes: approve/reject profiles, create the linked doctor/lab
--    rows on approval, and manage clinics and labs.
drop policy if exists profiles_admin_update on public.profiles;
create policy profiles_admin_update on public.profiles for update
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists doctors_admin_insert on public.doctors;
create policy doctors_admin_insert on public.doctors for insert
  with check (public.is_admin());
drop policy if exists doctors_admin_update on public.doctors;
create policy doctors_admin_update on public.doctors for update
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists clinics_admin_insert on public.clinics;
create policy clinics_admin_insert on public.clinics for insert
  with check (public.is_admin());
drop policy if exists clinics_admin_update on public.clinics;
create policy clinics_admin_update on public.clinics for update
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists labs_admin_insert on public.labs;
create policy labs_admin_insert on public.labs for insert
  with check (public.is_admin());
drop policy if exists labs_admin_update on public.labs;
create policy labs_admin_update on public.labs for update
  using (public.is_admin()) with check (public.is_admin());

-- 7) Admin actions are written to the audit log by the app.
drop policy if exists audit_admin_insert on public.audit_log;
create policy audit_admin_insert on public.audit_log for insert
  with check (public.is_admin() and actor_id = auth.uid());

-- 8) Table privileges (RLS still decides row access). Re-granted here so
--    this migration stands alone if 0006 was skipped.
grant select, insert, update, delete on public.profiles, public.patients,
  public.doctors, public.clinics, public.labs, public.consents,
  public.visits, public.prescriptions, public.lab_requests,
  public.lab_results, public.shares, public.access_log, public.audit_log
  to authenticated;
