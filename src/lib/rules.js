// Pure access/flow rules, mirrored by Supabase RLS (supabase/migrations/0002_rls.sql).
export const canDoctorSeePatient = (consents, doctorId, patientId) =>
  consents.some(c => c.doctorId === doctorId && c.patientId === patientId && !c.revokedAt);
export const canLabSeeRequest = (request, labId) => request.labId === labId && request.status !== 'draft';
export const canPatientSeeRecord = (record, patientId) => record.patientId === patientId;
export const canSendToLab = (visit) => visit.status === 'signed' && !!visit.signedAt;
export function signVisit(visit, doctorId, now = new Date().toISOString()) {
  if (!visit.consent) throw new Error('patient consent required before signing');
  return { ...visit, status: 'signed', signedBy: doctorId, signedAt: now };
}
export function sendLabRequest(visit, request) {
  if (!canSendToLab(visit)) throw new Error('nothing is sent unsigned');
  return { ...request, status: 'sent' };
}
export const shareIsActive = (share, now = Date.now()) =>
  !share.revokedAt && new Date(share.expiresAt).getTime() > now;
