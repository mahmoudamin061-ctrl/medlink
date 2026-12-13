import { useEffect, useRef, useState, type ReactNode } from 'react';
import { referenceBand } from './charts';

/* Shared improvement components. All data passed in comes from live queries
   or demo state; nothing here invents numbers or claims. */

/** Common lab tests with the unit and reference the lab usually reports.
    Prefill only: the lab can edit both before delivering. */
export const LAB_CATALOG: { test: string; unit: string; reference: string }[] = [
  { test: 'HbA1c', unit: '%', reference: 'below 5.7%' },
  { test: 'Fasting glucose', unit: 'mg/dL', reference: '70 - 99 mg/dL' },
  { test: 'Total cholesterol', unit: 'mg/dL', reference: 'below 200 mg/dL' },
  { test: 'LDL cholesterol', unit: 'mg/dL', reference: 'below 100 mg/dL' },
  { test: 'Creatinine', unit: 'mg/dL', reference: '0.6 - 1.3 mg/dL' },
  { test: 'Hemoglobin', unit: 'g/dL', reference: '12 - 16 g/dL' },
  { test: 'TSH', unit: 'mIU/L', reference: '0.4 - 4.5 mIU/L' },
  { test: 'Vitamin D', unit: 'ng/mL', reference: '30 - 100 ng/mL' },
];
export const catalogFor = (test: string) =>
  LAB_CATALOG.find(c => c.test.toLowerCase() === test.trim().toLowerCase());

/** Is a value outside its stated reference range? Wording stays factual:
    outside the reference range, never a diagnosis. */
export function resultFlag(value: string, reference: string | null | undefined):
  { outside: boolean; label: string } | null {
  const v = Number(value);
  const band = referenceBand(reference);
  if (!Number.isFinite(v) || !band) return null;
  if (v > band.high) return { outside: true, label: 'Above reference range' };
  if (v < band.low) return { outside: true, label: 'Below reference range' };
  return { outside: false, label: 'Within reference range' };
}

/** Change versus the previous result of the same test, when one exists. */
export function deltaLabel(current: string, previous: string | undefined, unit: string): string | null {
  if (previous === undefined) return null;
  const c = Number(current); const p = Number(previous);
  if (!Number.isFinite(c) || !Number.isFinite(p)) return null;
  const d = c - p;
  const rounded = Math.round(d * 100) / 100;
  if (rounded === 0) return `Same as previous result (${previous}${unit})`;
  return `${rounded > 0 ? 'Up' : 'Down'} ${Math.abs(rounded)}${unit} from previous result (${previous}${unit})`;
}

export function FlagChip({ value, reference }: { value: string; reference: string | null | undefined }) {
  const flag = resultFlag(value, reference);
  if (!flag) return null;
  return <span className={flag.outside ? 'flag-chip is-outside' : 'flag-chip is-inside'}>
    {flag.outside ? '▲ ' : '✓ '}{flag.label}</span>;
}

export function Skeleton({ label = 'Loading' }: { label?: string }) {
  return <div role="status" aria-label={label} className="skeleton-wrap">
    <span className="sr-only">{label}…</span>
    <span className="skeleton-line w-2/5" aria-hidden="true" />
    <span className="skeleton-line w-full" aria-hidden="true" />
    <span className="skeleton-line w-3/5" aria-hidden="true" />
  </div>;
}

export type SearchItem = { id: string; label: string; hint: string; run: () => void };
/** Ctrl+K / Cmd+K search within the signed-in role scope only. */
export function SearchPalette({ items, scope }: { items: SearchItem[]; scope: string }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault(); setOpen(o => !o); setQuery('');
      } else if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => { if (open) inputRef.current?.focus(); }, [open]);
  const shown = items.filter(i =>
    `${i.label} ${i.hint}`.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 12);
  return <>
    <button type="button" className="btn-ghost text-sm" onClick={() => { setOpen(true); setQuery(''); }}
      aria-haspopup="dialog">
      Search <span className="kbd" aria-hidden="true">Ctrl K</span>
      <span className="sr-only">within {scope}</span>
    </button>
    {open && <div className="palette-backdrop" role="presentation" onClick={() => setOpen(false)}>
      <div className="palette" role="dialog" aria-modal="true" aria-label={`Search ${scope}`}
        onClick={e => e.stopPropagation()}>
        <label className="sr-only" htmlFor="palette-input">Search {scope}</label>
        <input id="palette-input" ref={inputRef} className="input" type="search"
          placeholder={`Search ${scope}…`} value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && shown[0]) { shown[0].run(); setOpen(false); }
          }} />
        {shown.length === 0
          ? <p className="text-sm palette-empty">Nothing in {scope} matches “{query}”.</p>
          : <ul className="palette-list">
              {shown.map(i => <li key={i.id}>
                <button type="button" onClick={() => { i.run(); setOpen(false); }}>
                  <span className="font-semibold">{i.label}</span>
                  <span className="palette-hint">{i.hint}</span>
                </button></li>)}
            </ul>}
        <p className="palette-foot">Enter opens the first result. Escape closes.</p>
      </div>
    </div>}
  </>;
}

export type Notice = { id: string; text: string; at: string; run?: () => void };
/** Notifications derived from real events in this workspace. Unread state is
    kept in localStorage per account scope, never sent anywhere. */
export function Notifications({ scope, items }: { scope: string; items: Notice[] }) {
  const key = `medlink-seen-${scope}`;
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(key) ?? '[]') as string[]; }
    catch { return []; }
  });
  const unread = items.filter(i => !seen.includes(i.id)).length;
  const markAll = () => {
    const ids = items.map(i => i.id);
    setSeen(ids);
    try { localStorage.setItem(key, JSON.stringify(ids)); } catch { /* private mode */ }
  };
  return <div className="notice-wrap">
    <button type="button" className="btn-ghost text-sm" aria-expanded={open}
      onClick={() => setOpen(o => !o)}>
      Notifications{unread > 0 && <span className="notice-badge">{unread} new</span>}
    </button>
    {open && <div className="notice-panel" role="region" aria-label="Notifications">
      <div className="flex items-center justify-between gap-2">
        <b className="text-sm">Notifications</b>
        {items.length > 0 && <button type="button" className="text-sm underline"
          onClick={markAll}>Mark all read</button>}
      </div>
      {items.length === 0
        ? <p className="text-sm palette-empty">Nothing new. Lab deliveries, requests and approvals that need you will appear here.</p>
        : <ul className="notice-list">
            {items.slice(0, 10).map(i => <li key={i.id}>
              {i.run
                ? <button type="button" onClick={() => { i.run?.(); setOpen(false); }}>
                    <span>{i.text}</span>
                    <span className="palette-hint">{new Date(i.at).toLocaleString()}
                      {!seen.includes(i.id) ? ', new' : ''}</span>
                  </button>
                : <span><span>{i.text}</span>
                    <span className="palette-hint">{new Date(i.at).toLocaleString()}
                      {!seen.includes(i.id) ? ', new' : ''}</span></span>}
            </li>)}
          </ul>}
    </div>}
  </div>;
}

/** Confirm before a destructive or access-changing action. */
export function ConfirmDialog({ title, body, confirmLabel, onConfirm, onCancel }: {
  title: string; body: string; confirmLabel: string;
  onConfirm: () => void; onCancel: () => void;
}) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    confirmRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);
  return <div className="palette-backdrop" role="presentation" onClick={onCancel}>
    <div className="palette confirm-box" role="alertdialog" aria-modal="true"
      aria-label={title} onClick={e => e.stopPropagation()}>
      <h3 className="font-bold text-lg">{title}</h3>
      <p className="text-sm">{body}</p>
      <div className="flex flex-wrap gap-2 justify-end">
        <button type="button" className="btn-ghost" onClick={onCancel}>Keep as is</button>
        <button type="button" ref={confirmRef} className="btn" onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </div>
  </div>;
}

/** A clean sheet that is the only thing printed. Trigger with printSheet(). */
export function PrintSheet({ title, subtitle, children }: {
  title: string; subtitle: string; children: ReactNode;
}) {
  return <section className="print-sheet" aria-hidden="true">
    <header className="print-head">
      <div><b>MedLink</b><span>One connected history</span></div>
      <span>Sample data</span>
    </header>
    <h1>{title}</h1>
    <p className="print-sub">{subtitle}</p>
    {children}
    <footer className="print-foot">
      Printed {new Date().toLocaleString()}. Concept prototype with sample data.
      No diagnosis or drug recommendations: the doctor edits and signs every draft.
    </footer>
  </section>;
}
export function printSheet() { window.print(); }

/** Client-side CSV download, data already loaded in the workspace. */
export function downloadCsv(filename: string, rows: string[][]) {
  const esc = (c: string) => `"${c.replaceAll('"', '""')}"`;
  const blob = new Blob([rows.map(r => r.map(esc).join(',')).join('\n')],
    { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

/** Turnaround between request and delivered result, from real timestamps. */
export function turnaroundLabel(requestedAt: string, issuedAt: string): string | null {
  const ms = +new Date(issuedAt) - +new Date(requestedAt);
  if (!Number.isFinite(ms) || ms < 0) return null;
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `Turnaround ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `Turnaround ${hours}h ${mins % 60}m`;
  return `Turnaround ${Math.floor(hours / 24)} days`;
}

/** "Issued by lab" mark: lab name + upload time, on every result. */
export function IssuedBy({ lab, at }: { lab?: string | null; at: string }) {
  return <span className="issued-by">
    Issued by {lab ?? 'the lab'}, uploaded {new Date(at).toLocaleString()}
  </span>;
}

/** Printed prescription sheet: clinic, doctor, patient, date, medicines,
    allergies and current medications, signature and stamp spaces.
    This is the paper fallback pharmacists asked for. */
export function PrescriptionSheet({ clinic, doctor, patient, date, meds, allergies, currentMeds }: {
  clinic: string; doctor: string; patient: string; date: string;
  meds: { name: string; dose: string; frequency: string }[];
  allergies?: string | null; currentMeds?: string | null;
}) {
  return <section className="print-sheet rx-sheet" aria-hidden="true">
    <header className="print-head">
      <div><b>{clinic}</b><span>MedLink connected record</span></div>
      <span>Sample data</span>
    </header>
    <h1>Prescription</h1>
    <p className="print-sub">
      Patient: <b>{patient}</b>, Doctor: <b>{doctor}</b>, Date: {date}
    </p>
    <p><b>Allergies:</b> {allergies?.trim() ? allergies : 'None recorded, ask the patient'}</p>
    <p><b>Current medications:</b> {currentMeds?.trim() ? currentMeds : 'None recorded'}</p>
    <table>
      <thead><tr><th scope="col">Medicine</th><th scope="col">Dose</th><th scope="col">Frequency</th></tr></thead>
      <tbody>
        {meds.length
          ? meds.map((m, i) => <tr key={i}><td>{m.name}</td><td>{m.dose}</td><td>{m.frequency}</td></tr>)
          : <tr><td colSpan={3}>No medicines on this prescription.</td></tr>}
      </tbody>
    </table>
    <div className="rx-sign-row">
      <div className="rx-sign-box"><span>Doctor signature</span></div>
      <div className="rx-sign-box is-stamp"><span>Clinic stamp</span></div>
    </div>
    <footer className="print-foot">
      Signed by the doctor in MedLink. Paper copy for the pharmacy, sample data.
      No diagnosis or drug recommendations are made by the system.
    </footer>
  </section>;
}

/** Patient workspace labels, English and Arabic. Numbers and dates stay
    in Latin digits for readability in both languages. */
export const PATIENT_STRINGS = {
  en: {
    record: 'My Record', results: 'My Results', prescriptions: 'My Prescriptions',
    doctors: 'My Doctors', sharing: 'Sharing', emergency: 'Emergency Card',
    timeline: 'Timeline', refresh: 'Refresh', printSummary: 'Print record summary',
    myResults: 'My results', noResults: 'No results yet. Lab results delivered to your record appear here in one place.',
    myPrescriptions: 'My prescriptions', noPrescriptions: 'No signed prescriptions yet.',
    printPrescriptions: 'Print prescription', signedRx: 'Signed prescription',
    doctorsConsent: 'My doctors and consent',
    consentNote: 'Only doctors with your active consent can see your record. Grant or revoke consent here, it takes effect at once.',
    activeConsent: '✓ Active consent', noConsent: 'No consent',
    grant: 'Grant consent', revoke: 'Revoke consent',
    shareTitle: 'Share my record', createQr: 'Create QR share',
    copyLink: 'Copy share link', printCard: 'Print share card',
    myShares: 'My shares', accessLog: 'Access log',
    errorButton: 'There is an error in my data',
    healthTitle: 'Allergies and current medications',
    allergies: 'Allergies', currentMeds: 'Current medications',
    saveHealth: 'Save health details',
    completeness: 'Record completeness',
    reminders: 'Medication reminders',
    exportRecord: 'Export my record (JSON)',
    sample: 'sample data',
  },
  ar: {
    record: 'ملفي الطبي', results: 'نتائجي', prescriptions: 'روشتاتي',
    doctors: 'أطبائي', sharing: 'المشاركة', emergency: 'بطاقة الطوارئ',
    timeline: 'الخط الزمني', refresh: 'تحديث', printSummary: 'طباعة ملخص الملف',
    myResults: 'نتائجي', noResults: 'لا توجد نتائج بعد. نتائج المعمل التي تصل إلى ملفك تظهر هنا في مكان واحد.',
    myPrescriptions: 'روشتاتي', noPrescriptions: 'لا توجد روشتات موقعة بعد.',
    printPrescriptions: 'طباعة الروشتة', signedRx: 'روشتة موقعة',
    doctorsConsent: 'أطبائي والموافقة',
    consentNote: 'فقط الأطباء الذين لديهم موافقتك الفعالة يمكنهم رؤية ملفك. امنح أو اسحب الموافقة هنا، ويسري ذلك فورا.',
    activeConsent: '✓ موافقة فعالة', noConsent: 'لا توجد موافقة',
    grant: 'منح الموافقة', revoke: 'سحب الموافقة',
    shareTitle: 'مشاركة ملفي', createQr: 'إنشاء مشاركة QR',
    copyLink: 'نسخ رابط المشاركة', printCard: 'طباعة بطاقة المشاركة',
    myShares: 'مشاركاتي', accessLog: 'سجل الوصول',
    errorButton: 'يوجد خطأ في بياناتي',
    healthTitle: 'الحساسية والأدوية الحالية',
    allergies: 'الحساسية', currentMeds: 'الأدوية الحالية',
    saveHealth: 'حفظ البيانات الصحية',
    completeness: 'اكتمال الملف',
    reminders: 'تذكير الأدوية',
    exportRecord: 'تصدير ملفي (JSON)',
    sample: 'بيانات تجريبية',
  },
} as const;
export type PatientLang = keyof typeof PATIENT_STRINGS;
