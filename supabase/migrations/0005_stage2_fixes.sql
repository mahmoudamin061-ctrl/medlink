-- Stage 2 fixes discovered while wiring live data. NOT YET RUN — review, then
-- run in the Supabase SQL editor. Sample data only.

-- 1) Lab could read its requests and insert results, but had no UPDATE policy
--    on lab_requests, so it could never flip status to 'delivered'.
create policy lab_request_lab_update on public.lab_requests for update
  using (lab_id = public.my_lab_id())
  with check (lab_id = public.my_lab_id());

-- 2) Lab could not read the name of a patient whose request was sent to it
--    (patients select was own-record or doctor-consent only), so the queue
--    showed no patient name. Scope: only patients with a request at this lab.
create policy patient_lab_assigned on public.patients for select
  using (exists (select 1 from public.lab_requests r
                 where r.patient_id = public.patients.id
                   and r.lab_id = public.my_lab_id()));

-- 3) Realtime: lab_requests was not in the realtime publication, so the lab
--    queue would never receive live INSERT events.
alter publication supabase_realtime add table public.lab_requests;

-- 4) Tighten: prescription_doctor allowed inserting a prescription for a
--    DRAFT visit (patient visibility was signed-only, but the row could exist
--    unsigned). Require signed, matching the lab-request trigger rule.
drop policy prescription_doctor on public.prescriptions;
create policy prescription_doctor on public.prescriptions for all
  using (exists (select 1 from public.visits v where v.id = visit_id
                 and v.doctor_id = public.my_doctor_id()))
  with check (exists (select 1 from public.visits v where v.id = visit_id
                 and v.doctor_id = public.my_doctor_id() and v.status = 'signed'));
