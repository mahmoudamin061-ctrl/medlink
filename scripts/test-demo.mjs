import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { canDoctorSeePatient, canLabSeeRequest, canPatientSeeRecord, signVisit, sendLabRequest, shareIsActive }
  from '../src/lib/rules.js';
// Demo flow rules
const consents = [{ doctorId: 'd1', patientId: 'p1', revokedAt: null }];
assert.equal(canDoctorSeePatient(consents, 'd1', 'p1'), true);
assert.equal(canDoctorSeePatient(consents, 'd2', 'p1'), false, 'doctor without consent blocked');
assert.equal(canLabSeeRequest({ labId: 'l1', status: 'sent' }, 'l1'), true);
assert.equal(canLabSeeRequest({ labId: 'l1', status: 'sent' }, 'l2'), false, 'other lab blocked');
assert.equal(canPatientSeeRecord({ patientId: 'p1' }, 'p1'), true);
assert.equal(canPatientSeeRecord({ patientId: 'p1' }, 'p2'), false, 'other patient blocked');
assert.throws(() => sendLabRequest({ status: 'draft' }, {}), /unsigned/, 'unsigned cannot send');
assert.throws(() => signVisit({ status: 'draft', consent: false }, 'd1'), /consent/);
const signed = signVisit({ status: 'draft', consent: true }, 'd1');
assert.equal(sendLabRequest(signed, { status: 'draft' }).status, 'sent');
assert.equal(shareIsActive({ expiresAt: new Date(Date.now() + 3600e3).toISOString() }), true);
assert.equal(shareIsActive({ expiresAt: new Date(Date.now() - 3600e3).toISOString() }), false, 'expired share inactive');
// RLS SQL contains the three core rules + signed-only
const rls = readFileSync(new URL('../supabase/migrations/0002_rls.sql', import.meta.url), 'utf8');
for (const needle of ['patient_own_record', 'lab_request_assigned', 'has_active_consent',
  "status = 'signed'", 'require_signed_visit', 'enable row level security'])
  assert.ok(rls.includes(needle), `RLS missing: ${needle}`);
const schema = readFileSync(new URL('../supabase/migrations/0001_schema.sql', import.meta.url), 'utf8');
for (const t of ['profiles','patients','doctors','labs','clinics','consents','visits','prescriptions',
  'lab_requests','lab_results','shares','access_log','audit_log'])
  assert.ok(schema.includes(`public.${t}`), `schema missing table ${t}`);
console.log('All demo-flow + RLS checks passed.');
