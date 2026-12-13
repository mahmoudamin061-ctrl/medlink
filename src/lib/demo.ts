export type Role = 'doctor' | 'lab' | 'patient' | 'admin';
export const DEMO_ACCOUNTS: { role: Role; email: string; label: string }[] = [
  { role: 'doctor', email: 'doctor@demo.medlink', label: 'Dr Sample, Doctor (demo)' },
  { role: 'lab', email: 'lab@demo.medlink', label: 'Sample Lab, Lab (demo)' },
  { role: 'patient', email: 'patient@demo.medlink', label: 'Sara Sample, Patient (demo)' },
  { role: 'admin', email: 'admin@demo.medlink', label: 'MedLink Admin, Admin (demo)' },
];
export const READY_TRANSCRIPT =
  'Doctor: How have you been since the last visit? Patient: Sugar readings are still high in the morning. ' +
  'Doctor: We will continue the current medicine and repeat the HbA1c test, then review in one month.';
export const READY_DRAFT = {
  note: 'Follow-up visit. Morning readings still high per patient. Review in one month.',
  medicines: [{ name: 'Metformin', dose: '1000 mg', frequency: 'twice daily' }],
  labTest: 'HbA1c',
};
