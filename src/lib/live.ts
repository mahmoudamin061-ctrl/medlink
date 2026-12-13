import { supabase } from './supabase';

// Stage 2: live Supabase data layer. Every query below is filtered by Row Level
// Security in Postgres (supabase/migrations/0002_rls.sql); the client never
// decides access. Sample data only. No diagnosis or drug recommendations.

export type LiveRole = 'doctor' | 'lab' | 'patient' | 'admin';
export type Profile = {
  id: string; role: LiveRole; display_name: string;
  clinic_id: string | null; lab_id: string | null;
};
export type PatientRow = { id: string; full_name: string; date_of_birth: string | null };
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
  if (!supabase) throw new Error('Supabase is not configured — demo mode only.');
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
    return 'Nothing is sent unsigned — sign the visit first.';
  if (/Invalid login credentials/i.test(message))
    return 'Wrong email or password for this account.';
  return message;
}

// ---- Auth / profile ----
export async function fetchProfile(uid: string): Promise<Profile> {
  const { data, error } = await db().from('profiles')
    .select('id, role, display_name, clinic_id, lab_id').eq('id', uid).single();
  return unwrap(data as Profile | null, error);
}
export async function myDoctorRowId(uid: string): Promise<string> {
  const { data, error } = await db().from('doctors').select('id').eq('profile_id', uid).single();
  return unwrap(data as { id: string } | null, error).id;
}
export async function myPatientRow(uid: string): Promise<PatientRow> {
  const { data, error } = await db().from('patients')
    .select('id, full_name, date_of_birth').eq('profile_id', uid).single();
  return unwrap(data as PatientRow | null, error);
}

// ---- Doctor ----
export async function doctorPatients(): Promise<PatientRow[]> {
  // RLS: only patients with active consent for this doctor are returned.
  const { data, error } = await db().from('patients')
    .select('id, full_name, date_of_birth').order('full_name');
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
