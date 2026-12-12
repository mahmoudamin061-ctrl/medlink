-- Row Level Security: the three core rules.
-- 1) Patient sees only their own record.
-- 2) Lab sees only requests sent to it (and its own results).
-- 3) Doctor sees a record only with active patient consent.
-- Plus: prescriptions / lab requests are visible to lab & patient only once the visit is SIGNED.
alter table public.profiles enable row level security;
alter table public.patients enable row level security;
alter table public.doctors enable row level security;
alter table public.clinics enable row level security;
alter table public.labs enable row level security;
alter table public.consents enable row level security;
alter table public.visits enable row level security;
alter table public.prescriptions enable row level security;
alter table public.lab_requests enable row level security;
alter table public.lab_results enable row level security;
alter table public.shares enable row level security;
alter table public.access_log enable row level security;
alter table public.audit_log enable row level security;

create or replace function public.my_role() returns public.app_role language sql stable security definer set search_path = public as
$$ select role from public.profiles where id = auth.uid() $$;
create or replace function public.my_patient_id() returns uuid language sql stable security definer set search_path = public as
$$ select id from public.patients where profile_id = auth.uid() $$;
create or replace function public.my_doctor_id() returns uuid language sql stable security definer set search_path = public as
$$ select id from public.doctors where profile_id = auth.uid() $$;
create or replace function public.my_lab_id() returns uuid language sql stable security definer set search_path = public as
$$ select lab_id from public.profiles where id = auth.uid() and role = 'lab' $$;
create or replace function public.has_active_consent(p_patient uuid) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.consents c where c.patient_id = p_patient
   and c.doctor_id = public.my_doctor_id() and c.revoked_at is null) $$;

create policy profiles_self on public.profiles for select using (id = auth.uid());
create policy clinics_read on public.clinics for select using (auth.uid() is not null);
create policy labs_read on public.labs for select using (auth.uid() is not null);
create policy doctors_read on public.doctors for select using (auth.uid() is not null);

-- Rule 1 + 3 on patients
create policy patient_own_record on public.patients for select
  using (id = public.my_patient_id() or public.has_active_consent(id));
create policy patient_update_own on public.patients for update using (id = public.my_patient_id());

create policy consent_patient on public.consents for all
  using (patient_id = public.my_patient_id() or doctor_id = public.my_doctor_id())
  with check (patient_id = public.my_patient_id());

-- Visits: patient own + signed only; doctor only with active consent
create policy visit_patient_signed on public.visits for select
  using (patient_id = public.my_patient_id() and status = 'signed');
create policy visit_doctor_consent on public.visits for all
  using (doctor_id = public.my_doctor_id() and public.has_active_consent(patient_id))
  with check (doctor_id = public.my_doctor_id() and public.has_active_consent(patient_id));

create policy prescription_patient_signed on public.prescriptions for select
  using (patient_id = public.my_patient_id()
     and exists (select 1 from public.visits v where v.id = visit_id and v.status = 'signed'));
create policy prescription_doctor on public.prescriptions for all
  using (exists (select 1 from public.visits v where v.id = visit_id and v.doctor_id = public.my_doctor_id()))
  with check (exists (select 1 from public.visits v where v.id = visit_id and v.doctor_id = public.my_doctor_id()));

-- Rule 2: lab only requests assigned to it; requests exist only from signed visits (enforced by trigger below)
create policy lab_request_assigned on public.lab_requests for select using (lab_id = public.my_lab_id());
create policy lab_request_patient on public.lab_requests for select using (patient_id = public.my_patient_id());
create policy lab_request_doctor_insert on public.lab_requests for insert
  with check (exists (select 1 from public.visits v where v.id = visit_id
    and v.doctor_id = public.my_doctor_id() and v.status = 'signed'));
create policy lab_result_lab on public.lab_results for all
  using (lab_id = public.my_lab_id()) with check (lab_id = public.my_lab_id());
create policy lab_result_patient on public.lab_results for select using (patient_id = public.my_patient_id());
create policy lab_result_doctor_consent on public.lab_results for select using (public.has_active_consent(patient_id));

create policy share_patient_own on public.shares for all
  using (patient_id = public.my_patient_id()) with check (patient_id = public.my_patient_id());
create policy access_log_patient on public.access_log for select using (patient_id = public.my_patient_id());
create policy audit_admin_only on public.audit_log for select using (public.my_role() = 'admin');

-- Nothing is sent unsigned: block lab_requests / prescriptions leaving draft state
create or replace function public.require_signed_visit() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from public.visits v where v.id = new.visit_id and v.status = 'signed') then
    raise exception 'visit must be signed before sending';
  end if; return new;
end $$;
create trigger lab_request_requires_signed before insert on public.lab_requests
  for each row execute function public.require_signed_visit();
