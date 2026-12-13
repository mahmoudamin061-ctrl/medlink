import { supabase } from './supabase';

// Stage 2: live Supabase data layer. Every query below is filtered by Row Level
// Security in Postgres (supabase/migrations/0002_rls.sql); the client never
// decides access. Sample data only. No diagnosis or drug recommendations.

export type LiveRole = 'doctor' | 'lab' | 'patient' | 'admin';
export type SignupRole = 'patient' | 'doctor' | 'lab';
export type ProfileStatus = 'active' | 'pending' | 'rejected';
export type Profile = {
  id: string; role: LiveRole; display_name: string;
  clinic_id: string | null; lab_id: string | null;
  status: ProfileStatus; created_at?: string;
};
export type PatientRow = { id: string; full_name: string; date_of_birth: string | null;
  allergies?: string | null; current_medications?: string | null };
export type VisitRow = {
  id: string; patient_id: string; doctor_id: string; status: 'draft' | 'signed';
  transcript: string | null; note: string | null; signed_at: string | null; created_at: string;
};
export type PrescriptionRow = {
  id: string; visit_id: string; patient_id: string;
  items: { name: string; dose: string; frequency: string }[]; created_at: string;
};
export type LabRequestRow = {
  id: string; visit_id: string; patient_id: string; lab_id: string;
  test_name: string; status: 'sent' | 'result_ready' | 'delivered'; created_at: string;
  patients?: { full_name: string } | null;
};
export type LabResultRow = {
  id: string; request_id: string; patient_id: string; lab_id: string;
  value: string; unit: string | null; reference_range: string | null;
  report_path: string | null; issued_at: string;
  patients?: { full_name: string } | null;
  lab_requests?: { test_name: string } | null;
  labs?: { name: string } | null;
};
export type ConsentDoctorRow = {
  id: string; granted_at: string; revoked_at: string | null;
  doctors?: {
    id: string; full_name: string;
    clinics?: { name: string } | null;
  } | null;
};
export type ShareRow = {
  id: string; patient_id: string; token: string;
  expires_at: string; revoked_at: string | null; created_at: string;
};
export type AccessLogRow = {
  id: string; patient_id: string | null; share_id: string | null;
  actor: string; action: string; created_at: string;
};

// Seeded sample lab (0004_seed_sample.sql). Doctor flow prefers this lab and
// falls back to the first lab row readable under RLS.
export const SAMPLE_LAB_ID = '22222222-2222-2222-2222-222222222222';

function db() {
  if (!supabase) throw new Error('Supabase is not configured, demo mode only.');
  return supabase;
}
function unwrap<T>(data: T | null, error: { message: string } | null): T {
  if (error) throw new Error(readable(error.message));
  return data as T;
}
export function readable(message: string): string {
  if (/row-level security/i.test(message))
    return 'Blocked by access rules (RLS): this account cannot do that for this record.';
  if (/visit must be signed/i.test(message))
    return 'Nothing is sent unsigned, sign the visit first.';
  if (/Invalid login credentials/i.test(message))
    return 'Wrong email or password for this account. Check both and try again.';
  if (/already registered|already exists/i.test(message))
    return 'That email already has an account. Sign in instead, or use another email.';
  if (/password should be|weak password/i.test(message))
    return 'That password is too weak. Use at least 8 characters.';
  if (/email not confirmed/i.test(message))
    return 'Confirm your email first: open the confirmation link we sent, then sign in.';
  if (/rate limit|too many/i.test(message))
    return 'Too many attempts for now. Wait a few minutes, then try again.';
  if (/status/i.test(message) && /column|schema cache/i.test(message))
    return 'Sign up is not enabled on the database yet (migration 0009). Ask the admin to run it, then try again.';
  return message;
}

// ---- Auth / profile ----
export async function fetchProfile(uid: string): Promise<Profile> {
  const { data, error } = await db().from('profiles')
    .select('id, role, display_name, clinic_id, lab_id, status, created_at')
    .eq('id', uid).maybeSingle();
  if (!error) {
    if (!data) throw new Error('No MedLink profile for this account yet.');
    return data as Profile;
  }
  // Before migration 0009 runs there is no status column; existing accounts
  // keep working and count as active.
  if (/status/i.test(error.message) && /column|schema cache/i.test(error.message)) {
    const legacy = await db().from('profiles')
      .select('id, role, display_name, clinic_id, lab_id').eq('id', uid).maybeSingle();
    if (legacy.error) throw new Error(readable(legacy.error.message));
    if (!legacy.data) throw new Error('No MedLink profile for this account yet.');
    return { ...(legacy.data as Omit<Profile, 'status'>), status: 'active' };
  }
  throw new Error(readable(error.message));
}

type AuthUserLike = {
  id: string;
  user_metadata?: Record<string, unknown> | null;
};

/**
 * Create the profile (and patient row) for a fresh sign up. Role and name
 * travel in auth user_metadata, so this also works on the first sign in
 * after email confirmation, when no session existed at sign up time.
 * RLS (migration 0009) fixes the status per role: patient active,
 * doctor/lab pending. Safe to call twice.
 */
export async function ensureProfile(user: AuthUserLike): Promise<Profile> {
  try {
    return await fetchProfile(user.id);
  } catch (e) {
    if (!(e instanceof Error) || !/No MedLink profile/.test(e.message)) throw e;
  }
  const meta = user.user_metadata ?? {};
  const role = meta.medlink_role;
  const name = typeof meta.medlink_name === 'string' ? meta.medlink_name.trim() : '';
  if (role !== 'patient' && role !== 'doctor' && role !== 'lab')
    throw new Error('No MedLink profile for this account yet.');
  const ins = await db().from('profiles').insert({
    id: user.id, role, display_name: name || 'MedLink user',
    status: role === 'patient' ? 'active' : 'pending',
  });
  // A parallel auth-state load may have inserted first; that is fine.
  if (ins.error && !/duplicate|already exists/i.test(ins.error.message))
    throw new Error(readable(ins.error.message));
  if (role === 'patient') {
    const existing = await db().from('patients').select('id')
      .eq('profile_id', user.id).maybeSingle();
    if (!existing.data) {
      const row = await db().from('patients').insert({
        profile_id: user.id, full_name: name || 'MedLink patient',
      });
      if (row.error && !/duplicate|already exists/i.test(row.error.message))
        throw new Error(readable(row.error.message));
    }
  }
  return fetchProfile(user.id);
}

/**
 * Sign up. Returns 'confirm-email' when Supabase requires email
 * confirmation (no session yet; profile is created on first sign in via
 * ensureProfile), or the created profile when a session starts at once.
 */
export async function signUpAccount(args: {
  name: string; email: string; password: string; role: SignupRole;
}): Promise<{ kind: 'confirm-email' } | { kind: 'profile'; profile: Profile }> {
  const { data, error } = await db().auth.signUp({
    email: args.email, password: args.password,
    options: { data: { medlink_role: args.role, medlink_name: args.name } },
  });
  if (error) throw new Error(readable(error.message));
  // Supabase returns a user with no identities when the email is taken and
  // confirmation is on, to avoid leaking which emails exist.
  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0)
    throw new Error('That email already has an account. Sign in instead, or use another email.');
  if (!data.session || !data.user) return { kind: 'confirm-email' };
  const profile = await ensureProfile(data.user);
  return { kind: 'profile', profile };
}
export async function myDoctorRowId(uid: string): Promise<string> {
  const { data, error } = await db().from('doctors').select('id').eq('profile_id', uid).single();
  return unwrap(data as { id: string } | null, error).id;
}
export async function myPatientRow(uid: string): Promise<PatientRow> {
  const { data, error } = await db().from('patients')
    .select('*').eq('profile_id', uid).single();
  return unwrap(data as PatientRow | null, error);
}

// ---- Doctor ----
export async function doctorPatients(): Promise<PatientRow[]> {
  // RLS: only patients with active consent for this doctor are returned.
  const { data, error } = await db().from('patients')
    .select('*').order('full_name');
  return unwrap(data as PatientRow[] | null, error) ?? [];
}
export async function patientTimeline(patientId: string) {
  const [visits, prescriptions, results] = await Promise.all([
    db().from('visits').select('*').eq('patient_id', patientId)
      .order('created_at', { ascending: false }),
    db().from('prescriptions').select('*').eq('patient_id', patientId)
      .order('created_at', { ascending: false }),
    db().from('lab_results')
      .select('*, patients(full_name), lab_requests(test_name), labs(name)')
      .eq('patient_id', patientId)
      .order('issued_at', { ascending: false }),
  ]);
  return {
    visits: unwrap(visits.data as VisitRow[] | null, visits.error) ?? [],
    prescriptions: unwrap(prescriptions.data as PrescriptionRow[] | null, prescriptions.error) ?? [],
    results: unwrap(results.data as LabResultRow[] | null, results.error) ?? [],
  };
}
export async function doctorResults(): Promise<LabResultRow[]> {
  // RLS: lab_result_doctor_consent returns only results for patients with
  // active consent for this doctor. Joins may be null where a related row is
  // outside this doctor's policies; UI falls back to generic labels.
  const { data, error } = await db().from('lab_results')
    .select('*, patients(full_name), lab_requests(test_name), labs(name)')
    .order('issued_at', { ascending: false });
  return unwrap(data as LabResultRow[] | null, error) ?? [];
}
export async function doctorOverview(): Promise<{
  signedVisits: number; pendingRequests: number; deliveredRequests: number;
}> {
  // RLS: visits readable by their doctor; lab_requests readable by the
  // ordering doctor (migration 0007). Counts only, computed from real rows.
  const [visits, requests] = await Promise.all([
    db().from('visits').select('id, status'),
    db().from('lab_requests').select('id, status'),
  ]);
  const v = unwrap(visits.data as { status: string }[] | null, visits.error) ?? [];
  const r = unwrap(requests.data as { status: string }[] | null, requests.error) ?? [];
  return {
    signedVisits: v.filter(x => x.status === 'signed').length,
    pendingRequests: r.filter(x => x.status !== 'delivered').length,
    deliveredRequests: r.filter(x => x.status === 'delivered').length,
  };
}
export async function resolveLabId(): Promise<string> {
  const { data } = await db().from('labs').select('id').eq('id', SAMPLE_LAB_ID).maybeSingle();
  if (data?.id) return data.id as string;
  const first = await db().from('labs').select('id').limit(1).single();
  return unwrap(first.data as { id: string } | null, first.error).id;
}
/**
 * Order matters for RLS + trigger: insert draft visit, update it to signed,
 * only then insert prescription and lab_request (trigger blocks unsigned).
 */
export async function signAndSendVisit(args: {
  doctorRowId: string; patientId: string; transcript: string; note: string;
  meds: { name: string; dose: string; frequency: string }[]; labTest: string;
}): Promise<{ visitId: string; requestId: string }> {
  const draft = await db().from('visits').insert({
    patient_id: args.patientId, doctor_id: args.doctorRowId, status: 'draft',
    transcript: args.transcript, note: args.note,
  }).select('id').single();
  const visitId = unwrap(draft.data as { id: string } | null, draft.error).id;

  const signed = await db().from('visits')
    .update({ status: 'signed', signed_at: new Date().toISOString(), signed_by: args.doctorRowId })
    .eq('id', visitId).select('id').single();
  unwrap(signed.data, signed.error);

  if (args.meds.length > 0) {
    const rx = await db().from('prescriptions').insert({
      visit_id: visitId, patient_id: args.patientId, items: args.meds,
    });
    if (rx.error) throw new Error(readable(rx.error.message));
  }
  const labId = await resolveLabId();
  const req = await db().from('lab_requests').insert({
    visit_id: visitId, patient_id: args.patientId, lab_id: labId,
    test_name: args.labTest, status: 'sent',
  }).select('id').single();
  const requestId = unwrap(req.data as { id: string } | null, req.error).id;
  return { visitId, requestId };
}

// ---- Lab ----
export async function labRequests(): Promise<LabRequestRow[]> {
  // RLS: only requests assigned to this lab. Patient name join may be null
  // until migration 0005 grants labs read on assigned patients.
  const { data, error } = await db().from('lab_requests')
    .select('*, patients(full_name)').order('created_at', { ascending: false });
  return unwrap(data as LabRequestRow[] | null, error) ?? [];
}
export async function labDeliveredResults(): Promise<LabResultRow[]> {
  // RLS: only results issued by this lab. Patient/test joins may be null if
  // a policy is missing; the UI falls back to ids/labels rather than hiding rows.
  const { data, error } = await db().from('lab_results')
    .select('*, patients(full_name), lab_requests(test_name), labs(name)')
    .order('issued_at', { ascending: false });
  return unwrap(data as LabResultRow[] | null, error) ?? [];
}
export async function deliverResult(args: {
  request: LabRequestRow; labId: string; value: string; unit: string;
  referenceRange: string; reportPath: string | null;
}): Promise<{ statusUpdated: boolean; result: LabResultRow }> {
  const ins = await db().from('lab_results').insert({
    request_id: args.request.id, patient_id: args.request.patient_id, lab_id: args.labId,
    value: args.value, unit: args.unit || null,
    reference_range: args.referenceRange || null, report_path: args.reportPath,
  }).select('*').single();
  const result = unwrap(ins.data as LabResultRow | null, ins.error);
  // Needs the lab UPDATE policy proposed in 0005; result is already delivered
  // to the patient record even if this status flip is blocked.
  const upd = await db().from('lab_requests')
    .update({ status: 'delivered' }).eq('id', args.request.id).select('id');
  return { statusUpdated: !upd.error && (upd.data?.length ?? 0) > 0, result };
}
export function subscribeLabRequestsLive(onInsert: (row: LabRequestRow) => void) {
  const client = supabase;
  if (!client) return () => {};
  const ch = client.channel('lab-requests-live')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'lab_requests' },
      (p: { new: LabRequestRow }) => onInsert(p.new))
    .subscribe();
  return () => { void client.removeChannel(ch); };
}

/**
 * Live timeline refresh for one patient record. Needs lab_results / visits /
 * prescriptions in the supabase_realtime publication (migration 0008); until
 * that is applied the subscription simply never fires and the visible Refresh
 * button in the UI remains the fallback. RLS still filters every event.
 */
export function subscribeRecordLive(
  patientId: string,
  onChange: (table: string) => void,
) {
  const client = supabase;
  if (!client) return () => {};
  const filter = `patient_id=eq.${patientId}`;
  const ch = client.channel(`record-live-${patientId}`)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'lab_results', filter },
      () => onChange('lab_results'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'visits', filter },
      () => onChange('visits'))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'prescriptions', filter },
      () => onChange('prescriptions'))
    .subscribe();
  return () => { void client.removeChannel(ch); };
}

// ---- Patient ----
export async function myDoctors(patientId: string): Promise<ConsentDoctorRow[]> {
  // RLS: consent_patient lets the patient read their own consents;
  // doctors_read / clinics_read allow authenticated reads of name + clinic.
  const { data, error } = await db().from('consents')
    .select('id, granted_at, revoked_at, doctors(id, full_name, clinics(name))')
    .eq('patient_id', patientId).is('revoked_at', null)
    .order('granted_at', { ascending: false });
  return unwrap(data as ConsentDoctorRow[] | null, error) ?? [];
}
export type DoctorDirectoryRow = {
  id: string; full_name: string; clinics?: { name: string } | null;
};
/** Every doctor the patient could grant consent to (doctors_read policy),
    plus the patient's own consents including revoked ones, so consent can
    be granted, revoked and granted again. consent_patient is FOR ALL with
    with-check patient_id = my_patient_id(), so no migration is needed. */
export async function doctorDirectory(): Promise<DoctorDirectoryRow[]> {
  const { data, error } = await db().from('doctors')
    .select('id, full_name, clinics(name)').order('full_name');
  return unwrap(data as DoctorDirectoryRow[] | null, error) ?? [];
}
export async function myConsents(patientId: string): Promise<ConsentDoctorRow[]> {
  const { data, error } = await db().from('consents')
    .select('id, granted_at, revoked_at, doctors(id, full_name, clinics(name))')
    .eq('patient_id', patientId)
    .order('granted_at', { ascending: false });
  return unwrap(data as ConsentDoctorRow[] | null, error) ?? [];
}
export async function grantConsent(patientId: string, doctorId: string): Promise<void> {
  const { error } = await db().from('consents').upsert(
    { patient_id: patientId, doctor_id: doctorId, scope: 'record_access',
      granted_at: new Date().toISOString(), revoked_at: null },
    { onConflict: 'patient_id,doctor_id,scope' });
  if (error) throw new Error(readable(error.message));
}
export async function revokeConsent(consentId: string): Promise<void> {
  const { data, error } = await db().from('consents')
    .update({ revoked_at: new Date().toISOString() }).eq('id', consentId).select('id');
  if (error) throw new Error(readable(error.message));
  if (!data?.length) throw new Error('Consent could not be revoked for this account.');
}
export async function createShare(patientId: string, hours: number): Promise<ShareRow> {
  const expires = new Date(Date.now() + hours * 3600_000).toISOString();
  const { data, error } = await db().from('shares')
    .insert({ patient_id: patientId, expires_at: expires }).select('*').single();
  return unwrap(data as ShareRow | null, error);
}
export async function revokeShare(shareId: string): Promise<void> {
  const { data, error } = await db().from('shares')
    .update({ revoked_at: new Date().toISOString() }).eq('id', shareId).select('id');
  if (error) throw new Error(readable(error.message));
  if (!data?.length) throw new Error('Share could not be revoked for this account.');
}
export async function myShares(patientId: string): Promise<ShareRow[]> {
  const { data, error } = await db().from('shares').select('*')
    .eq('patient_id', patientId).order('created_at', { ascending: false });
  return unwrap(data as ShareRow[] | null, error) ?? [];
}
export async function myAccessLog(patientId: string): Promise<AccessLogRow[]> {
  const { data, error } = await db().from('access_log').select('*')
    .eq('patient_id', patientId).order('created_at', { ascending: false }).limit(50);
  return unwrap(data as AccessLogRow[] | null, error) ?? [];
}

// ---- Admin ----
// Every query here relies on the is_admin() policies in migration 0009;
// a non-admin account gets empty results or an RLS error, never data.
export type AdminOverview = {
  patients: number; doctors: number; labs: number; clinics: number;
  visitsSigned: number; visitsDraft: number;
  requestsPending: number; requestsDelivered: number;
  sharesActive: number; pendingApprovals: number;
};
export type ClinicRow = { id: string; name: string; created_at: string };
export type LabRow = { id: string; name: string; created_at: string };
export type AuditRow = {
  id: string; actor_id: string | null; action: string;
  entity: string | null; entity_id: string | null; created_at: string;
};

async function countRows(
  table: string,
  // Postgrest filter builder; typed loosely, the query shape is fixed here.
  filter?: (q: any) => any,
): Promise<number> {
  let q = db().from(table).select('id', { count: 'exact', head: true });
  if (filter) q = filter(q);
  const { count, error } = await q;
  if (error) throw new Error(readable(error.message));
  return count ?? 0;
}

export async function adminOverview(): Promise<AdminOverview> {
  const now = new Date().toISOString();
  const [patients, doctors, labs, clinics, visitsSigned, visitsDraft,
    requestsPending, requestsDelivered, sharesActive, pendingApprovals] =
    await Promise.all([
      countRows('patients'),
      countRows('doctors'),
      countRows('labs'),
      countRows('clinics'),
      countRows('visits', q => q.eq('status', 'signed')),
      countRows('visits', q => q.eq('status', 'draft')),
      countRows('lab_requests', q => q.neq('status', 'delivered')),
      countRows('lab_requests', q => q.eq('status', 'delivered')),
      countRows('shares', q => q.is('revoked_at', null).gt('expires_at', now)),
      countRows('profiles', q => q.eq('status', 'pending')),
    ]);
  return {
    patients, doctors, labs, clinics, visitsSigned, visitsDraft,
    requestsPending, requestsDelivered, sharesActive, pendingApprovals,
  };
}

export async function adminProfiles(): Promise<Profile[]> {
  const { data, error } = await db().from('profiles')
    .select('id, role, display_name, clinic_id, lab_id, status, created_at')
    .order('created_at', { ascending: false });
  return unwrap(data as Profile[] | null, error) ?? [];
}
export async function adminClinics(): Promise<ClinicRow[]> {
  const { data, error } = await db().from('clinics')
    .select('id, name, created_at').order('name');
  return unwrap(data as ClinicRow[] | null, error) ?? [];
}
export async function adminLabs(): Promise<LabRow[]> {
  const { data, error } = await db().from('labs')
    .select('id, name, created_at').order('name');
  return unwrap(data as LabRow[] | null, error) ?? [];
}
export async function adminActivity(): Promise<{
  audit: AuditRow[]; access: AccessLogRow[];
}> {
  const [audit, access] = await Promise.all([
    db().from('audit_log').select('*')
      .order('created_at', { ascending: false }).limit(50),
    db().from('access_log').select('*')
      .order('created_at', { ascending: false }).limit(50),
  ]);
  return {
    audit: unwrap(audit.data as AuditRow[] | null, audit.error) ?? [],
    access: unwrap(access.data as AccessLogRow[] | null, access.error) ?? [],
  };
}

async function audit(adminId: string, action: string, entity: string, entityId: string) {
  // Best effort: the admin action already succeeded, a failed log line
  // should not undo it in the UI.
  await db().from('audit_log').insert({
    actor_id: adminId, action, entity, entity_id: entityId,
  });
}

/**
 * Approve a pending doctor or lab. Doctor: creates the doctors row linked
 * by profile_id (clinic optional). Lab: creates the labs row and links it
 * on the profile. Then flips status to active. Safe to retry.
 */
export async function approveProfile(args: {
  adminId: string; profile: Profile; clinicId?: string | null;
}): Promise<void> {
  const p = args.profile;
  if (p.role === 'doctor') {
    const existing = await db().from('doctors').select('id')
      .eq('profile_id', p.id).maybeSingle();
    if (!existing.data) {
      const ins = await db().from('doctors').insert({
        profile_id: p.id, full_name: p.display_name,
        clinic_id: args.clinicId || null,
      });
      if (ins.error) throw new Error(readable(ins.error.message));
    }
    const upd = await db().from('profiles')
      .update({ status: 'active', clinic_id: args.clinicId || null })
      .eq('id', p.id).select('id');
    if (upd.error) throw new Error(readable(upd.error.message));
    if (!upd.data?.length)
      throw new Error('Approval did not apply. Check this account is an active admin, then try again.');
  } else if (p.role === 'lab') {
    let labId = p.lab_id;
    if (!labId) {
      const ins = await db().from('labs').insert({ name: p.display_name })
        .select('id').single();
      labId = unwrap(ins.data as { id: string } | null, ins.error).id;
      // Link first, activate second, so a retry reuses this lab row.
      const link = await db().from('profiles').update({ lab_id: labId })
        .eq('id', p.id).select('id');
      if (link.error) throw new Error(readable(link.error.message));
    }
    const upd = await db().from('profiles').update({ status: 'active' })
      .eq('id', p.id).select('id');
    if (upd.error) throw new Error(readable(upd.error.message));
    if (!upd.data?.length)
      throw new Error('Approval did not apply. Check this account is an active admin, then try again.');
  } else {
    throw new Error('Only doctor and lab accounts need approval.');
  }
  await audit(args.adminId, `approve_${p.role}`, 'profiles', p.id);
}

export async function rejectProfile(args: {
  adminId: string; profile: Profile;
}): Promise<void> {
  const upd = await db().from('profiles').update({ status: 'rejected' })
    .eq('id', args.profile.id).select('id');
  if (upd.error) throw new Error(readable(upd.error.message));
  if (!upd.data?.length)
    throw new Error('Rejection did not apply. Check this account is an active admin, then try again.');
  await audit(args.adminId, `reject_${args.profile.role}`, 'profiles', args.profile.id);
}

export async function addClinic(adminId: string, name: string): Promise<ClinicRow> {
  const { data, error } = await db().from('clinics').insert({ name })
    .select('id, name, created_at').single();
  const row = unwrap(data as ClinicRow | null, error);
  await audit(adminId, 'add_clinic', 'clinics', row.id);
  return row;
}
export async function addLab(adminId: string, name: string): Promise<LabRow> {
  const { data, error } = await db().from('labs').insert({ name })
    .select('id, name, created_at').single();
  const row = unwrap(data as LabRow | null, error);
  await audit(adminId, 'add_lab', 'labs', row.id);
  return row;
}

// ---- Priority features (migration 0010) ----
export async function updateMyHealth(patientId: string, allergies: string, meds: string): Promise<void> {
  const { data, error } = await db().from('patients')
    .update({ allergies: allergies.trim() || null, current_medications: meds.trim() || null })
    .eq('id', patientId).select('id');
  if (error) throw new Error(readable(error.message) +
    ' If this mentions a missing column, migration 0010 has not run yet.');
  if (!data?.length) throw new Error('Your health details could not be saved for this account.');
}
/** Record per-visit consent (granted or refused) in the access log.
    Needs the access_log insert policy in migration 0010; callers treat a
    failure as non-blocking and tell the user it was not logged yet. */
export async function logVisitConsent(patientId: string, doctorName: string, granted: boolean): Promise<void> {
  const { error } = await db().from('access_log').insert({
    patient_id: patientId,
    actor: doctorName,
    action: granted ? 'visit_consent_granted' : 'visit_consent_refused_manual_entry',
  });
  if (error) throw new Error(readable(error.message));
}
export type CorrectionRow = {
  id: string; patient_id: string; field_ref: string; message: string;
  status: 'open' | 'resolved'; created_at: string; resolved_at: string | null;
  patients?: { full_name: string } | null;
};
export async function createCorrection(patientId: string, fieldRef: string, message: string): Promise<CorrectionRow> {
  const { data, error } = await db().from('correction_requests')
    .insert({ patient_id: patientId, field_ref: fieldRef, message })
    .select('*').single();
  if (error) throw new Error(readable(error.message) +
    ' If this mentions a missing table, migration 0010 has not run yet.');
  return data as CorrectionRow;
}
export async function myCorrections(patientId: string): Promise<CorrectionRow[]> {
  const { data, error } = await db().from('correction_requests')
    .select('*').eq('patient_id', patientId)
    .order('created_at', { ascending: false });
  if (error) return []; // table arrives with migration 0010
  return (data as CorrectionRow[]) ?? [];
}
export async function adminCorrections(): Promise<CorrectionRow[]> {
  const { data, error } = await db().from('correction_requests')
    .select('*, patients(full_name)')
    .order('created_at', { ascending: false });
  if (error) return [];
  return (data as CorrectionRow[]) ?? [];
}
export async function resolveCorrection(id: string): Promise<void> {
  const { data, error } = await db().from('correction_requests')
    .update({ status: 'resolved', resolved_at: new Date().toISOString() })
    .eq('id', id).select('id');
  if (error) throw new Error(readable(error.message));
  if (!data?.length) throw new Error('Correction request could not be resolved.');
}
