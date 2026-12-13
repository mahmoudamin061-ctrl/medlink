-- MedLink priority features from validation. Sample data only.
-- Idempotent: safe to run more than once in the Supabase SQL editor.
--
-- 1) Allergies + current medications on the patient record. The patient
--    edits their own row (patient_update_own already exists); a doctor
--    reads them only with active consent (patient_own_record already
--    covers select). No new policy needed for these columns.
-- 2) Per-visit consent recorded in access_log: doctor (with active record
--    consent) or the patient may insert a consent entry for that patient.
-- 3) "There is an error in my data" correction requests: patient inserts
--    and reads their own; admin reads and resolves all.

alter table public.patients add column if not exists allergies text;
alter table public.patients add column if not exists current_medications text;

-- Seed the sample patient so the demo story shows real fields.
update public.patients
set allergies = coalesce(allergies, 'Penicillin (sample data)'),
    current_medications = coalesce(current_medications, 'Metformin 1000 mg twice daily (sample data)')
where id = '44444444-4444-4444-4444-444444444444';

-- Per-visit consent entries in the access log.
drop policy if exists access_log_consent_insert on public.access_log;
create policy access_log_consent_insert on public.access_log for insert
  with check (
    patient_id = public.my_patient_id()
    or public.has_active_consent(patient_id)
  );

create table if not exists public.correction_requests (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients(id) on delete cascade,
  field_ref text not null default 'Record',
  message text not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz default now(),
  resolved_at timestamptz
);
alter table public.correction_requests enable row level security;

drop policy if exists correction_patient_insert on public.correction_requests;
create policy correction_patient_insert on public.correction_requests for insert
  with check (patient_id = public.my_patient_id());
drop policy if exists correction_patient_select on public.correction_requests;
create policy correction_patient_select on public.correction_requests for select
  using (patient_id = public.my_patient_id());
drop policy if exists correction_admin_select on public.correction_requests;
create policy correction_admin_select on public.correction_requests for select
  using (public.is_admin());
drop policy if exists correction_admin_update on public.correction_requests;
create policy correction_admin_update on public.correction_requests for update
  using (public.is_admin()) with check (public.is_admin());

grant select, insert, update on public.correction_requests to authenticated;
grant insert on public.access_log to authenticated;
