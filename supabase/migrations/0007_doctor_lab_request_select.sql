-- Live test: doctor could insert a lab request but not read it back
-- (no SELECT policy), so return=representation inserts failed with 403.
create policy lab_request_doctor_select on public.lab_requests for select
  using (exists (select 1 from public.visits v
                 where v.id = visit_id and v.doctor_id = public.my_doctor_id()));
