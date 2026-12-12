-- Stage 2 live test found: tables created via SQL editor have no privileges
-- for the authenticated role, so RLS policies never get a chance to apply.
-- Grant table privileges; Row Level Security still decides row access.
grant select, insert, update, delete on public.profiles, public.patients,
  public.doctors, public.clinics, public.labs, public.consents,
  public.visits, public.prescriptions, public.lab_requests,
  public.lab_results, public.shares, public.access_log, public.audit_log
  to authenticated;
