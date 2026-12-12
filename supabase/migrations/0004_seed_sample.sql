-- SAMPLE DATA ONLY (fake names). Run after creating the three auth users and
-- replacing the UUIDs below with their auth.users ids, or use the demo mode instead.
insert into public.clinics (id, name) values ('11111111-1111-1111-1111-111111111111','Sample Clinic (demo)') on conflict do nothing;
insert into public.labs (id, name) values ('22222222-2222-2222-2222-222222222222','Sample Lab (demo)') on conflict do nothing;
-- insert into public.profiles (id, role, display_name, clinic_id) values ('<doctor-auth-uuid>','doctor','Dr Sample','11111111-1111-1111-1111-111111111111');
-- insert into public.profiles (id, role, display_name, lab_id) values ('<lab-auth-uuid>','lab','Sample Lab Staff','22222222-2222-2222-2222-222222222222');
-- insert into public.profiles (id, role, display_name) values ('<patient-auth-uuid>','patient','Sara Sample');
-- insert into public.doctors (profile_id, clinic_id, full_name) values ('<doctor-auth-uuid>','11111111-1111-1111-1111-111111111111','Dr Sample');
-- insert into public.patients (profile_id, full_name) values ('<patient-auth-uuid>','Sara Sample');
