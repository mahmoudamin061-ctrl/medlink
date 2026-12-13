import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import Logo from './components/Logo';
import {
  ChartCard, StatStrip, BarChart, TrendChart, TimelineDiagram, LoopDiagram,
  referenceBand, ageLabel, type TimelineEvent,
} from './components/charts';
import { loginConsult, clinicReception, labTechnician, patientPhone } from './photos';
import { DEMO_ACCOUNTS, READY_TRANSCRIPT, READY_DRAFT, type Role } from './lib/demo';
import { supabase, supabaseConfigured, signIn } from './lib/supabase';
import { canSendToLab, signVisit, sendLabRequest } from './lib/rules.js';
import {
  fetchProfile, ensureProfile, signUpAccount,
  myDoctorRowId, myPatientRow, doctorPatients, patientTimeline,
  doctorResults, doctorOverview, myDoctors,
  signAndSendVisit, labRequests, labDeliveredResults, deliverResult,
  subscribeLabRequestsLive, subscribeRecordLive,
  createShare, revokeShare, myShares, myAccessLog, readable,
  adminOverview, adminProfiles, adminClinics, adminLabs, adminActivity,
  approveProfile, rejectProfile, addClinic, addLab,
  type Profile, type PatientRow, type LabRequestRow, type LabResultRow,
  type SignupRole,
} from './lib/live';

type Med = { name: string; dose: string; frequency: string };
type State = {
  consent: boolean; transcript: string; note: string; meds: Med[]; labTest: string;
  visit: { status: string; signedAt?: string; consent: boolean };
  request: { labId: string; patientId: string; test: string; status: string } | null;
  result: { value: string; issuedAt: string } | null;
  share: { token: string; expiresAt: string } | null; accessLog: string[];
};
const initial: State = { consent: false, transcript: '', note: '', meds: [], labTest: 'HbA1c',
  visit: { status: 'draft', consent: false }, request: null, result: null, share: null, accessLog: [] };

export default function App() {
  const [role, setRole] = useState<Role | null>(null);          // demo mode only
  const [profile, setProfile] = useState<Profile | null>(null); // live session
  const [checking, setChecking] = useState(supabaseConfigured);
  const [profileError, setProfileError] = useState('');
  const [s, setS] = useState<State>(initial);
  const [toast, setToast] = useState('');
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(''), 4500); };

  // Restore a live Supabase session and route by profile role (no switcher).
  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    const load = async (user: { id: string; user_metadata?: Record<string, unknown> } | undefined) => {
      if (!user) { if (alive) { setProfile(null); setChecking(false); } return; }
      // ensureProfile also provisions a fresh sign up on first sign in
      // (for example after email confirmation), using signup metadata.
      try { const p = await ensureProfile(user); if (alive) { setProfile(p); setProfileError(''); } }
      catch (e) { if (alive) setProfileError(readable(e instanceof Error ? e.message : 'Profile load failed')); }
      finally { if (alive) setChecking(false); }
    };
    void supabase.auth.getSession().then(({ data }) => load(data.session?.user));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      if (session?.user) void load(session.user);
      else if (alive) { setProfile(null); setChecking(false); }
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signOut = async () => {
    setRole(null); setS(initial); setProfileError('');
    if (profile && supabase) { await supabase.auth.signOut(); setProfile(null); }
  };

  if (checking) return <div className="min-h-dvh grid place-items-center" role="status" aria-label="Loading MedLink"><Logo size={44} /></div>;
  if (!role && !profile && profileError) return (
    <div className="min-h-dvh grid place-items-center p-5"><div className="card max-w-md w-full space-y-3">
      <Logo size={44} /><h1 className="text-xl font-bold">Signed in, but your profile could not load</h1>
      <p className="text-sm" style={{ color: 'var(--danger)' }}>{profileError}</p>
      <p className="text-sm" style={{ color: 'var(--muted)' }}>This usually means the account has no MedLink profile yet, or the connection dropped. Try again, or sign out and use a demo account.</p>
      <div className="flex gap-2">
        <button className="btn" onClick={() => window.location.reload()}>Try again</button>
        <button className="btn-ghost" onClick={signOut}>Sign out</button>
      </div></div></div>);
  if (!role && !profile) return <Login onPick={setRole} say={say} toast={toast} />;
  if (profile && profile.status !== 'active') return (
    <PendingApproval profile={profile} toast={toast} say={say} onSignOut={signOut}
      onRefresh={async () => {
        try { setProfile(await fetchProfile(profile.id)); }
        catch (e) { say(readable(e instanceof Error ? e.message : 'Status check failed')); }
      }} />);
  const liveRole = profile?.role;
  const activeRole = liveRole ?? role;
  const band = activeRole === 'doctor'
    ? { src: clinicReception, w: 1400, h: 844,
        alt: 'Clinic reception staff at the front desk',
        text: 'My Patients, Patient Record, Results in one place, and New Visit for the selected patient.' }
    : activeRole === 'lab'
    ? { src: labTechnician, w: 1400, h: 933,
        alt: 'Lab technician examining a sample under a microscope',
        text: 'Pending Requests to deliver, Delivered Results in one place, and Patients at this lab.' }
    : activeRole === 'patient'
    ? { src: patientPhone, w: 1400, h: 788,
        alt: 'Patient checking health readings on a phone',
        text: 'My Record, My Results, My Prescriptions, My Doctors, and Sharing. You control who sees your record.' }
    : activeRole === 'admin'
    ? { src: clinicReception, w: 1400, h: 844,
        alt: 'Clinic reception staff at the front desk',
        text: 'Overview counts, Approvals for new doctors and labs, Users, Clinics and Labs, and Activity.' }
    : null;
  return (
    <div className="min-h-dvh">
      <header className="app-header on-navy flex flex-wrap items-center justify-between gap-2 px-5 py-3 sticky top-0 z-10">
        <Logo /><div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="capitalize">{profile ? `${profile.display_name}, ${liveRole}` : `${role}, demo account`}</span>
          <span className="mode-chip">{profile ? 'Live, sample data' : 'Demo mode, sample data'}</span>
          <button className="btn-ghost" onClick={signOut}>Sign out</button>
        </div></header>
      <main className="shell-main max-w-6xl mx-auto px-4 py-6 sm:px-6 space-y-6">
        {band
          ? <div className="role-band">
              <img src={band.src} width={band.w} height={band.h} alt={band.alt} loading="lazy" />
              <p className="band-text text-[15px] leading-relaxed">
                <b className="capitalize">{activeRole} workspace.</b> {band.text}</p>
            </div>
          : <p className="text-sm rounded-xl border px-4 py-3" style={{ borderColor: 'var(--line)', background: 'var(--mist-2)' }}>
              Admin account. Access for every role stays enforced by Row Level Security.</p>}
        {profile && liveRole === 'doctor' && <LiveDoctor profile={profile} say={say} />}
        {profile && liveRole === 'lab' && <LiveLab profile={profile} say={say} />}
        {profile && liveRole === 'patient' && <LivePatient profile={profile} say={say} />}
        {profile && liveRole === 'admin' && <LiveAdmin profile={profile} say={say} />}
        {!profile && role === 'doctor' && <Doctor s={s} setS={setS} say={say} />}
        {!profile && role === 'lab' && <Lab s={s} setS={setS} say={say} />}
        {!profile && role === 'patient' && <Patient s={s} setS={setS} say={say} />}
        {!profile && role === 'admin' && <DemoAdmin s={s} say={say} />}
        <footer className="text-xs leading-relaxed pt-2" style={{ color: 'var(--muted)' }}>
          <p>Concept prototype with sample data. No diagnosis or drug recommendations: the AI drafts,
            the doctor edits and signs. Audio is deleted in the proposed design after transcription.
            Goal: fewer repeated tests.</p>
          <p className="mt-1">Photographs: <a className="underline" href="https://www.pexels.com/photo/woman-in-white-suit-with-stethoscope-talking-to-a-person-7579823/">cottonbro studio</a>,{' '}
            <a className="underline" href="https://www.pexels.com/photo/a-receptionist-and-a-practitioner-at-the-reception-4269274/">Cedric Fauntleroy</a>,{' '}
            <a className="underline" href="https://www.pexels.com/photo/woman-wearing-a-white-lab-coat-looking-through-a-microscope-8770727/">Gustavo Fring</a>,{' '}
            <a className="underline" href="https://www.pexels.com/photo/healthy-person-woman-hand-6823504/">Artem Podrez</a> (Pexels).</p>
        </footer>
      </main>
      {toast && <div role="status" aria-live="polite"
        className="fixed bottom-5 left-1/2 -translate-x-1/2 z-20 max-w-[92vw] font-semibold rounded-xl px-4 py-3 flex items-center gap-3"
        style={{ background: 'var(--navy)', color: 'var(--paper)', boxShadow: 'var(--toast-shadow)' }}>
        <span>{toast}</span>
        <button type="button" aria-label="Dismiss message" className="font-bold" onClick={() => setToast('')}>×</button>
      </div>}
    </div>);
}

function Login({ onPick, say, toast }: { onPick: (r: Role) => void; say: (m: string) => void; toast: string }) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [signupRole, setSignupRole] = useState<SignupRole>('patient');
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const realLogin = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!email.trim() || !password) { say('Enter your email and password.'); return; }
    setBusy(true);
    try { const { error } = await signIn(email.trim(), password); if (error) throw error; say('Signed in, loading your record…'); }
    catch (e) { say(readable(e instanceof Error ? e.message : 'Login failed')); }
    finally { setBusy(false); }
  };
  const realSignup = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setNotice('');
    if (name.trim().length < 2) { say('Enter your full name so your record is labelled correctly.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { say('Enter a valid email address, for example sara@example.com.'); return; }
    if (password.length < 8) { say('Choose a password of at least 8 characters.'); return; }
    if (!supabaseConfigured) {
      // Demo sign up: simulated account, straight into the demo workspace.
      say(`Demo account created for ${name.trim()} as ${signupRole}. Sample data only.`);
      onPick(signupRole);
      return;
    }
    setBusy(true);
    try {
      const result = await signUpAccount({
        name: name.trim(), email: email.trim(), password, role: signupRole,
      });
      if (result.kind === 'confirm-email') {
        setMode('signin'); setPassword('');
        setNotice(`Account created for ${email.trim()}. Confirm your email: open the link we sent, then sign in here. ` +
          (signupRole === 'patient'
            ? 'Your record is created on your first sign in.'
            : `After that, an admin approves your ${signupRole} account before you can use it.`));
      } else if (result.profile.status === 'pending') {
        say('Account created. An admin must approve it before you can use MedLink.');
      } else {
        say('Account created, loading your record…');
      }
    } catch (e) { say(readable(e instanceof Error ? e.message : 'Sign up failed')); }
    finally { setBusy(false); }
  };
  return (<div className="min-h-dvh grid lg:grid-cols-2">
    <figure className="login-photo">
      <img src={loginConsult} width={1400} height={933} fetchPriority="high"
        alt="Doctor consulting a patient in a clinic office" />
      <figcaption className="login-caption on-navy">
        <Logo size={40} />
        <span className="text-[15px]">One connected history, from visit to lab result.</span>
        <span className="text-xs" style={{ color: 'var(--baby)' }}>
          Photo: <a className="underline" href="https://www.pexels.com/photo/woman-in-white-suit-with-stethoscope-talking-to-a-person-7579823/">cottonbro studio</a>, Pexels</span>
      </figcaption>
    </figure>
    <div className="grid place-items-center px-5 py-10">
      <div className="w-full max-w-md space-y-5">
        <div>
          <h1 className="text-3xl font-bold" style={{ letterSpacing: '-.015em' }}>
            {mode === 'signin' ? 'Sign in' : 'Create your account'}</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>
            {mode === 'signin'
              ? 'Doctor, lab, patient and admin each sign in to their own account. Sample data only.'
              : 'Patients can start at once. Doctor and lab accounts are approved by an admin first. Sample data only.'}</p>
        </div>
        {notice && <p className="text-sm rounded-xl border px-4 py-3" role="status"
          style={{ borderColor: 'var(--line)', background: 'var(--mist-2)' }}>{notice}</p>}
        {mode === 'signin' ? <>
        <form className="space-y-4" onSubmit={realLogin}>
          <label className="block text-sm font-medium">Email
            <input className="input mt-1" type="email" autoComplete="username" placeholder="doctor@example.com"
              value={email} onChange={e => setEmail(e.target.value)} /></label>
          <label className="block text-sm font-medium">Password
            <input className="input mt-1" type="password" autoComplete="current-password" placeholder="Password"
              value={password} onChange={e => setPassword(e.target.value)} /></label>
          <button className="btn w-full" type="submit" disabled={!supabaseConfigured || busy}>
            {!supabaseConfigured ? 'Live login not configured, use a demo account' : busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <button type="button" className="btn-ghost w-full"
          onClick={() => { setMode('signup'); setNotice(''); }}>
          New to MedLink? Sign up</button>
        </> : <>
        <form className="space-y-4" onSubmit={realSignup}>
          <label className="block text-sm font-medium">
            {signupRole === 'lab' ? 'Lab name' : 'Full name'}
            <input className="input mt-1" type="text" autoComplete="name"
              placeholder={signupRole === 'lab' ? 'Sample Lab' : 'Sara Sample'}
              value={name} onChange={e => setName(e.target.value)} /></label>
          <fieldset>
            <legend className="text-sm font-medium">I am signing up as</legend>
            <div className="grid grid-cols-3 gap-2 mt-1">
              {(['patient', 'doctor', 'lab'] as SignupRole[]).map(r =>
                <label key={r} className="btn-ghost capitalize role-choice"
                  style={signupRole === r
                    ? { background: 'var(--navy)', color: 'var(--paper)', borderColor: 'var(--navy)' }
                    : undefined}>
                  <input type="radio" name="signup-role" value={r} className="sr-only"
                    checked={signupRole === r} onChange={() => setSignupRole(r)} />
                  {r}</label>)}
            </div>
            <p className="text-xs mt-2" style={{ color: 'var(--muted)' }}>
              {signupRole === 'patient'
                ? 'Your own record, created when you first sign in. You control consent and sharing.'
                : `An admin approves ${signupRole} accounts before they can see any record.`}</p>
          </fieldset>
          <label className="block text-sm font-medium">Email
            <input className="input mt-1" type="email" autoComplete="email" placeholder="sara@example.com"
              value={email} onChange={e => setEmail(e.target.value)} /></label>
          <label className="block text-sm font-medium">Password
            <input className="input mt-1" type="password" autoComplete="new-password"
              placeholder="At least 8 characters"
              value={password} onChange={e => setPassword(e.target.value)} /></label>
          <button className="btn w-full" type="submit" disabled={busy}>
            {busy ? 'Creating account…' : supabaseConfigured ? 'Sign up' : 'Sign up (demo)'}</button>
        </form>
        <button type="button" className="btn-ghost w-full"
          onClick={() => { setMode('signin'); setNotice(''); }}>
          Already have an account? Sign in</button>
        </>}
        <div className="pt-4 space-y-2" style={{ borderTop: '1px solid var(--line)' }}>
          <p className="text-sm" style={{ color: 'var(--muted)' }}>Demo mode (sample data, works offline):</p>
          {DEMO_ACCOUNTS.map(a => <button key={a.role} className="btn-ghost w-full justify-between text-left" onClick={() => onPick(a.role)}>
            <span>{a.label}</span><span className="text-xs" style={{ color: 'var(--muted)' }}>{a.email}</span></button>)}
        </div>
        {toast && <p className="text-sm font-medium" role="status">{toast}</p>}
        <div className="pt-2">
          <h2 className="text-base font-semibold mb-2">How MedLink works</h2>
          <LoopDiagram />
        </div>
      </div>
    </div>
  </div>);
}

/** Visible but not yet functional, per user request. */
function AddPatientButton({ say }: { say: (m: string) => void }) {
  return <button type="button" aria-disabled="true" title="Add patient, coming soon"
    className="btn-ghost opacity-50 cursor-not-allowed"
    onClick={() => say('Add patient is coming soon.')}>
    + Add patient <span className="text-xs">(Coming soon)</span></button>;
}

type SectionDef = { id: string; label: string; badge?: number };
/** Section tabs: horizontal scroll row on mobile, sidebar column on md+. */
function SectionLayout({ label, sections, active, onSelect, context, children }: {
  label: string; sections: SectionDef[]; active: string;
  onSelect: (id: string) => void; context?: React.ReactNode; children: React.ReactNode;
}) {
  return <div className="flex flex-col md:flex-row gap-5 items-start">
    <nav aria-label={label} className="section-nav on-navy w-full md:w-56 shrink-0 md:sticky md:top-24">
      <span className="nav-group-label">{label}</span>
      {sections.map(sec => {
        const selected = sec.id === active;
        return <button key={sec.id} type="button" onClick={() => onSelect(sec.id)}
          aria-current={selected ? 'page' : undefined}>
          <span>{sec.label}</span>
          {sec.badge !== undefined && <span className="badge">{sec.badge}</span>}
        </button>;
      })}
    </nav>
    <div className="flex-1 min-w-0 w-full space-y-5">
      {context && <p className="context-line">{context}</p>}
      {children}
    </div>
  </div>;
}

/** Demo-mode record events from the shared demo state. */
function demoEvents(s: State): TimelineEvent[] {
  const ev: TimelineEvent[] = [];
  if (s.visit.status === 'signed') {
    ev.push({ id: 'demo-visit', kind: 'visit', title: 'Visit signed by the doctor',
      detail: s.note || 'Visit note signed. Nothing was sent unsigned.',
      at: s.visit.signedAt ?? new Date().toISOString() });
    if (s.meds.length) ev.push({ id: 'demo-rx', kind: 'prescription', title: 'Prescription signed',
      detail: s.meds.map(m => `${m.name} ${m.dose}, ${m.frequency}`).join('; '),
      at: s.visit.signedAt ?? new Date().toISOString() });
  }
  if (s.request && !s.result) ev.push({ id: 'demo-req', kind: 'request',
    title: `Lab request sent: ${s.request.test}`,
    detail: 'Waiting at Sample Lab. The result lands in this record when delivered.',
    at: new Date().toISOString() });
  if (s.result) ev.push({ id: 'demo-result', kind: 'result',
    title: `HbA1c ${s.result.value}% delivered`,
    detail: 'Issued by Sample Lab, reference below 5.7%, in the patient record.',
    at: s.result.issuedAt });
  return ev;
}
function ResultCard({ result, patientName }: { result: LabResultRow; patientName?: string }) {
  return <div className="signed-note space-y-1">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <b>{result.lab_requests?.test_name ?? 'Lab result'}</b>
      <span className="text-2xl font-bold text-sky2-300">{result.value}{result.unit ?? ''}</span>
    </div>
    <p className="text-sm text-sky2-200">
      {patientName ?? result.patients?.full_name ?? 'Patient (sample data)'}
      {', issued '}{when(result.issued_at)}
      {result.labs?.name ? `, ${result.labs.name}` : ', lab'}
    </p>
    {result.reference_range && <p className="text-sm">Reference: {result.reference_range}</p>}
    {result.report_path && <p className="text-xs text-baby">Report: {result.report_path}</p>}
    <p className="text-xs text-baby">sample data, in patient record</p>
  </div>;
}

function Doctor({ s, setS, say }: { s: State; setS: (f: (p: State) => State) => void; say: (m: string) => void }) {
  const [section, setSection] = useState('patients');
  const [recording, setRecording] = useState(false); const [secs, setSecs] = useState(0);
  const [newMed, setNewMed] = useState<Med>({ name: '', dose: '', frequency: '' });
  const stream = useRef<MediaStream | null>(null);
  useEffect(() => { if (!recording) return; const t = setInterval(() => setSecs(x => x + 1), 1000); return () => clearInterval(t); }, [recording]);
  const startRec = async () => {
    try { stream.current = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { /* graceful fallback: simulated recording for demo */ }
    setSecs(0); setRecording(true);
  };
  const stopRec = () => {
    stream.current?.getTracks().forEach(t => t.stop()); setRecording(false);
    // Demo mode / AI fallback: ready transcript. Real path: POST audio to /api/transcribe (server key), then audio deleted.
    setS(p => ({ ...p, transcript: READY_TRANSCRIPT, note: READY_DRAFT.note, meds: READY_DRAFT.medicines, labTest: READY_DRAFT.labTest }));
    say('Transcribed. Audio is deleted in the proposed design.');
  };
  const sign = () => {
    try {
      const visit = signVisit({ ...s.visit, consent: s.consent }, 'doctor-demo');
      const request = sendLabRequest(visit, { labId: 'lab-demo', patientId: 'patient-demo', test: s.labTest, status: 'draft' });
      setS(p => ({ ...p, visit, request }));
      say('Signed and sent to the lab. Nothing is sent unsigned.');
    } catch (e) { say(e instanceof Error ? e.message : 'Cannot sign'); }
  };
  return (<>
    <h2 className="text-2xl font-bold">Doctor dashboard</h2>
    <SectionLayout label="Doctor sections" active={section} onSelect={setSection}
      context={<>Doctor workspace, selected patient <b>Sara Sample</b>, sample data</>} sections={[
      { id: 'patients', label: 'My Patients', badge: 1 },
      { id: 'record', label: 'Patient Record' },
      { id: 'results', label: 'Results', badge: s.result ? 1 : 0 },
      { id: 'visit', label: 'New Visit' },
    ]}>
    {section === 'patients' && <>
      <StatStrip stats={[
        { label: 'Consented patients', value: 1, note: 'sample data' },
        { label: 'Signed visits', value: s.visit.status === 'signed' ? 1 : 0 },
        { label: 'Pending lab requests', value: s.request && !s.result ? 1 : 0 },
        { label: 'Delivered results', value: s.result ? 1 : 0 },
      ]} />
      <div className="card space-y-3"><div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">My patients (with active consent)</h3><AddPatientButton say={say} /></div>
      <p className="rounded-xl px-3 py-2 bg-navy-700 ring-2 ring-sky2-400">Sara Sample{' '}
        <span className="text-xs text-baby">sample data, ✓ Selected, active consent</span></p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-ghost text-sm" onClick={() => setSection('record')}>View record</button>
        <button type="button" className="btn text-sm" onClick={() => setSection('visit')}>New visit</button>
      </div></div></>}
    {section === 'record' && <div className="card space-y-3">
      <h3 className="font-semibold">Patient record: Sara Sample</h3>
      <TimelineDiagram events={demoEvents(s)}
        emptyText="No signed visits yet. Start one in New Visit, and the visit, prescription, lab request and result will appear here in order." />
    </div>}
    {section === 'results' && <div className="space-y-5">
      <ChartCard title="HbA1c trend: Sara Sample" context="sample data">
        <TrendChart title="HbA1c for Sara Sample" unit="%"
          band={referenceBand('below 5.7%')}
          points={s.result ? [{ at: s.result.issuedAt, value: Number(s.result.value) }] : []} />
      </ChartCard>
      <div className="card space-y-3">
      <h3 className="font-semibold">Results: all my patients</h3>
      {s.result
        ? <div className="rounded-xl px-4 py-3 border border-sky2-400/25 bg-navy-900/40">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <b>HbA1c</b><span className="text-2xl font-bold text-sky2-300">{s.result.value}%</span></div>
            <p className="text-sm text-sky2-200">Sara Sample, issued {when(s.result.issuedAt)}, Sample Lab</p>
            <p className="text-sm">Reference: below 5.7%</p>
            <p className="text-xs text-baby">sample data, in patient record</p></div>
        : <p className="text-sm text-sky2-200">No results yet. Delivered lab results for your patients appear here in one place.</p>}
      </div></div>}
    {section === 'visit' && <div className="card space-y-3"><h3 className="font-semibold">New visit: Sara Sample</h3>
      <label className="flex gap-2 items-center"><input type="checkbox" checked={s.consent}
        onChange={e => setS(p => ({ ...p, consent: e.target.checked }))} /> Patient consents to recording and record access</label>
      {!recording
        ? <button className="btn" disabled={!s.consent} onClick={startRec}>● Record visit</button>
        : <div className="flex items-center gap-3"><span className="text-red-400 animate-pulse">●</span>
            <span>{String(Math.floor(secs / 60)).padStart(2, '0')}:{String(secs % 60).padStart(2, '0')}</span>
            <span className="flex gap-1 items-end h-6">{[0, 1, 2, 3, 4, 5].map(i =>
              <span key={i} className="wave-bar w-1.5 bg-sky2-400 rounded" style={{ height: 18, animationDelay: `${i * 0.12}s` }} />)}</span>
            <button className="btn" onClick={stopRec}>Stop &amp; transcribe</button></div>}
      {s.transcript && <><p className="text-sm"><b>Transcript:</b> {s.transcript}</p>
        <label className="block text-sm">AI draft note (edit before signing)
          <textarea className="input mt-1" rows={3} value={s.note} onChange={e => setS(p => ({ ...p, note: e.target.value }))} /></label>
        <div><b className="text-sm">Prescription draft</b>
          {s.meds.map((m, i) => <p key={i} className="text-sm">{m.name} {m.dose}, {m.frequency}
            <button className="ml-2 text-sky2-300" onClick={() => setS(p => ({ ...p, meds: p.meds.filter((_, j) => j !== i) }))}>remove</button></p>)}
          <div className="flex flex-wrap gap-2 mt-2">
            <input className="input" placeholder="Medicine" value={newMed.name} onChange={e => setNewMed({ ...newMed, name: e.target.value })} />
            <input className="input" placeholder="Dose" value={newMed.dose} onChange={e => setNewMed({ ...newMed, dose: e.target.value })} />
            <input className="input" placeholder="Frequency" value={newMed.frequency} onChange={e => setNewMed({ ...newMed, frequency: e.target.value })} />
            <button className="btn-ghost" onClick={() => newMed.name && setS(p => ({ ...p, meds: [...p.meds, newMed] }))}>Add</button></div></div>
        <label className="block text-sm">Lab request
          <input className="input mt-1" value={s.labTest} onChange={e => setS(p => ({ ...p, labTest: e.target.value }))} /></label>
        <SignaturePad />
        <button className="btn" onClick={sign} disabled={s.visit.status === 'signed'}>
          {s.visit.status === 'signed' ? `Signed ${s.visit.signedAt?.slice(11, 16)}, sent to lab` : 'Sign & send'}</button>
        {!canSendToLab(s.visit) && <p className="text-xs text-baby">Unsigned drafts are never sent.</p>}</>}
    </div>}
    </SectionLayout></>);
}

function SignaturePad() {
  const ref = useRef<HTMLCanvasElement>(null); const drawing = useRef(false);
  const pos = (e: React.PointerEvent) => { const r = ref.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  return <canvas ref={ref} width={420} height={110} className="bg-navy-900 border border-sky2-400/30 rounded-xl touch-none max-w-full"
    aria-label="Signature pad"
    onPointerDown={e => { drawing.current = true; const c = ref.current!.getContext('2d')!; const p = pos(e); c.strokeStyle = '#7fd6ac'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(p.x, p.y); }}
    onPointerMove={e => { if (!drawing.current) return; const c = ref.current!.getContext('2d')!; const p = pos(e); c.lineTo(p.x, p.y); c.stroke(); }}
    onPointerUp={() => { drawing.current = false; }} />;
}

function Lab({ s, setS, say }: { s: State; setS: (f: (p: State) => State) => void; say: (m: string) => void }) {
  const [section, setSection] = useState('pending');
  const [value, setValue] = useState('8.1'); const [file, setFile] = useState('');
  const request = s.request;
  const pending = request && !s.result ? 1 : 0;
  return (<><h2 className="text-2xl font-bold">Lab</h2>
    <SectionLayout label="Lab sections" active={section} onSelect={setSection}
      context={<>Sample Lab workspace, <b>{pending} pending</b>, <b>{s.result ? 1 : 0} delivered</b>, sample data</>} sections={[
      { id: 'pending', label: 'Pending Requests', badge: pending },
      { id: 'delivered', label: 'Delivered Results', badge: s.result ? 1 : 0 },
      { id: 'patients', label: 'Patients', badge: request ? 1 : 0 },
    ]}>
    <div className="grid gap-5 lg:grid-cols-2">
      <ChartCard title="Requests by status" context="sample data">
        <BarChart emptyText="No requests yet. Signed requests sent to this lab will be counted here."
          items={[
            { label: 'Pending', value: pending, tone: 'sky' },
            { label: 'Delivered', value: s.result ? 1 : 0, tone: 'green' },
          ]} />
      </ChartCard>
      <ChartCard title="Requests by test" context="sample data">
        <BarChart emptyText="No requests yet, so there is no test mix to show."
          items={request ? [{ label: request.test, value: 1, tone: 'navy' }] : []} />
      </ChartCard>
    </div>
    {section === 'pending' && (!request
      ? <div className="card">No pending requests. Signed requests sent to this lab appear here live.</div>
      : s.result
        ? <div className="card space-y-2"><p className="text-sm">No pending requests.</p>
            <button type="button" className="btn-ghost text-sm" onClick={() => setSection('delivered')}>
              View delivered results</button></div>
        : <div className="card space-y-3">
            <h3 className="font-semibold">Deliver result: {request.test} for Sara Sample</h3>
            <p className="text-xs text-baby">sample data, status {request.status}</p>
            <label className="block text-sm">Result value (%)<input className="input mt-1" inputMode="decimal" value={value} onChange={e => setValue(e.target.value)} /></label>
            <p className="text-sm text-sky2-200">Reference: below 5.7%</p>
            <label className="block text-sm">Report file (optional)<input type="file" className="block mt-1 text-sm" onChange={e => setFile(e.target.files?.[0]?.name ?? '')} /></label>
            {file && <p className="text-sm">Report: {file}</p>}
            <button className="btn" onClick={() => {
              if (!value.trim() || Number.isNaN(Number(value))) { say('Enter the result as a number, for example 8.1.'); return; }
              setS(p => ({ ...p, result: { value: value.trim(), issuedAt: new Date().toISOString() },
                request: p.request ? { ...p.request, status: 'delivered' } : p.request }));
              setSection('delivered');
              say(`Delivered ${request.test} ${value.trim()}% to Sara Sample, now visible in the patient record.`); }}>
              Upload &amp; deliver result</button>
          </div>)}
    {section === 'delivered' && <div className="card space-y-3">
      <h3 className="font-semibold">Delivered results</h3>
      {s.result && request
        ? <><p className="text-sm rounded-xl px-3 py-2 bg-navy-700 ring-1 ring-emerald-300/50" role="status">
            ✓ Delivered to the patient record: {request.test} <b>{s.result.value}%</b> for Sara Sample,
            issued {when(s.result.issuedAt)}.</p>
          <div className="rounded-xl px-4 py-3 border border-sky2-400/25 bg-navy-900/40">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <b>{request.test}</b><span className="text-2xl font-bold text-sky2-300">{s.result.value}%</span></div>
            <p className="text-sm text-sky2-200">Sara Sample, issued {when(s.result.issuedAt)}, Sample Lab</p>
            <p className="text-sm">Reference: below 5.7%</p>
            <p className="text-xs text-baby">sample data, in patient record</p></div></>
        : <p className="text-sm text-sky2-200">Nothing delivered yet. Results you deliver are listed here in one place.</p>}
    </div>}
    {section === 'patients' && <div className="card space-y-3">
      <h3 className="font-semibold">Patients with requests at this lab</h3>
      {request
        ? <div className="rounded-xl px-4 py-3 border border-sky2-400/25">
            <b>Sara Sample</b><span className="block text-xs text-baby mt-1">sample data,
              {' '}{pending} pending, {s.result ? 1 : 0} delivered</span>
            <button type="button" className="btn-ghost text-sm mt-2"
              onClick={() => setSection(s.result ? 'delivered' : 'pending')}>View requests</button></div>
        : <p className="text-sm text-sky2-200">No patients yet. Patients appear here when a signed request is sent to this lab.</p>}
    </div>}
    </SectionLayout></>);
}

function Patient({ s, setS, say }: { s: State; setS: (f: (p: State) => State) => void; say: (m: string) => void }) {
  const [section, setSection] = useState('record');
  const [qr, setQr] = useState(''); const [hours, setHours] = useState(24);
  const makeShare = async () => {
    const token = Math.random().toString(36).slice(2, 12);
    const expiresAt = new Date(Date.now() + hours * 3600_000).toISOString();
    setS(p => ({ ...p, share: { token, expiresAt } }));
    setQr(await QRCode.toDataURL(`${location.origin}/share/${token}`));
    say(`Share link created, expires in ${hours}h.`);
  };
  return (<><h2 className="text-2xl font-bold">My record: Sara Sample</h2>
    <SectionLayout label="Patient sections" active={section} onSelect={setSection}
      context={<>Your record, <b>Sara Sample</b>. You control consent and sharing, sample data</>} sections={[
      { id: 'record', label: 'My Record' },
      { id: 'results', label: 'My Results', badge: s.result ? 1 : 0 },
      { id: 'prescriptions', label: 'My Prescriptions', badge: s.visit.status === 'signed' && s.meds.length ? 1 : 0 },
      { id: 'doctors', label: 'My Doctors', badge: 1 },
      { id: 'sharing', label: 'Sharing', badge: s.share ? 1 : 0 },
    ]}>
    {section === 'record' && <div className="card space-y-3"><h3 className="font-semibold">Timeline: Sara Sample</h3>
      <TimelineDiagram events={demoEvents(s)}
        emptyText="No signed visits yet. When a doctor signs a visit, it appears here with its prescription and lab result." />
    </div>}
    {section === 'results' && <div className="space-y-5">
      <ChartCard title="HbA1c trend" context="sample data">
        <TrendChart title="My HbA1c" unit="%" band={referenceBand('below 5.7%')}
          points={s.result ? [{ at: s.result.issuedAt, value: Number(s.result.value) }] : []} />
      </ChartCard>
      <div className="card space-y-3"><h3 className="font-semibold">My results</h3>
      {s.result
        ? <div className="rounded-xl px-4 py-3 border border-sky2-400/25 bg-navy-900/40">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <b>HbA1c</b><span className="text-2xl font-bold text-sky2-300">{s.result.value}%</span></div>
            <p className="text-sm text-sky2-200">Issued {when(s.result.issuedAt)}, Sample Lab</p>
            <p className="text-sm">Reference: below 5.7%</p>
            <p className="text-xs text-baby">sample data</p></div>
        : <p className="text-sm text-sky2-200">No results yet. Lab results delivered to your record appear here.</p>}
      </div></div>}
    {section === 'prescriptions' && <div className="card space-y-3"><h3 className="font-semibold">My prescriptions</h3>
      {s.visit.status === 'signed' && s.meds.length
        ? <div className="rounded-xl px-4 py-3 border border-sky2-400/25 bg-navy-900/40 space-y-1">
            {s.meds.map((m, i) => <p key={i} className="text-sm"><b>{m.name}</b> {m.dose}, {m.frequency}</p>)}
            <p className="text-xs text-baby">Signed by the doctor, sample data</p></div>
        : <p className="text-sm text-sky2-200">No signed prescriptions yet.</p>}
    </div>}
    {section === 'doctors' && <div className="card space-y-3"><h3 className="font-semibold">My doctors</h3>
      <div className="rounded-xl px-4 py-3 border border-sky2-400/25">
        <b>Dr Sample</b>
        <span className="block text-xs text-baby mt-1">Sample Clinic, active consent, sample data</span></div>
      <p className="text-sm text-sky2-200">Only doctors with your active consent can see your record.</p>
    </div>}
    {section === 'sharing' && <div className="space-y-5">
      <StatStrip stats={[
        { label: 'Active shares', value: s.share ? 1 : 0, note: 'sample data' },
        { label: 'Views logged', value: s.accessLog.length },
        { label: 'Doctors with consent', value: 1 },
      ]} />
      <div className="card space-y-3"><h3 className="font-semibold">Share my record</h3>
      <div className="flex gap-2">{[1, 24, 168].map(h =>
        <button key={h} className={hours === h ? 'btn' : 'btn-ghost'} onClick={() => setHours(h)}>{h === 168 ? '7 days' : `${h}h`}</button>)}</div>
      <button className="btn" onClick={makeShare}>Create QR share</button>
      {qr && s.share && <div className="space-y-2"><img src={qr} alt="Share QR code" className="rounded-xl w-44" />
        <p className="text-sm break-all">{location.origin}/share/{s.share.token}</p>
        <p className="text-xs text-baby">Expires {new Date(s.share.expiresAt).toLocaleString()}</p>
        <button className="btn-ghost" onClick={() => setS(p => ({ ...p, accessLog: [...p.accessLog, `Viewed via share, ${new Date().toLocaleTimeString()}`] }))}>
          Simulate a view (demo)</button></div>}
      <div><b className="text-sm">Access log</b>
        {s.accessLog.length
          ? s.accessLog.map((a, i) => <p key={i} className="text-sm">{a}</p>)
          : <p className="text-sm text-sky2-200">No accesses logged yet.</p>}</div>
      </div></div>}
    </SectionLayout></>);
}

// ---------------- Live (Supabase) screens ----------------
// Same flows as demo mode, backed by Postgres + RLS. Sample data only.

function useLoad<T>(fn: () => Promise<T>, say: (m: string) => void, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    fn().then(d => { if (alive) { setData(d); setError(''); } })
      .catch(e => {
        if (!alive) return;
        const m = readable(e instanceof Error ? e.message : 'Load failed');
        setError(m); say(m);
      });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, reload: () => setTick(t => t + 1) };
}
function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <div className="space-y-2" role="alert">
    <p className="text-sm text-red-300">Could not load: {message}</p>
    <button type="button" className="btn-ghost text-sm" onClick={onRetry}>Try again</button>
  </div>;
}
const when = (iso: string) => new Date(iso).toLocaleString();

function Timeline({ patientId, say, notify = false }:
  { patientId: string; say: (m: string) => void; notify?: boolean }) {
  const { data, error, reload } = useLoad(() => patientTimeline(patientId), say, [patientId]);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  useEffect(() => { if (data) setUpdatedAt(new Date()); }, [data]);
  // Auto-refresh when the lab/doctor writes to this record (migration 0008
  // publishes lab_results/visits/prescriptions; Refresh button is the fallback).
  useEffect(() => subscribeRecordLive(patientId, table => {
    reload();
    if (notify && table === 'lab_results') say('New lab result arrived in your record.');
    else if (notify) say('Your record was updated.');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [patientId]);
  const bar = <div className="flex flex-wrap items-center justify-between gap-2">
    <span className="text-xs text-sky2-200/70">
      {updatedAt ? `Updated ${updatedAt.toLocaleTimeString()}` : 'Loading…'}</span>
    <button type="button" className="btn-ghost text-sm" onClick={() => { reload(); say('Timeline refreshed.'); }}>
      Refresh</button></div>;
  if (!data) return <div className="space-y-2">{bar}
    {error ? <LoadError message={error} onRetry={reload} />
      : <p className="text-sm text-sky2-200">Loading timeline…</p>}</div>;
  return <div className="space-y-2">{bar}<TimelineList data={data} /></div>;
}
type TimelineData = Awaited<ReturnType<typeof patientTimeline>>;
function timelineEvents(data: TimelineData): TimelineEvent[] {
  return [
    ...data.visits.map(v => ({
      id: `visit-${v.id}`, kind: 'visit' as const,
      title: v.status === 'signed' ? 'Visit signed by the doctor' : 'Visit draft, not sent',
      detail: v.note ?? 'Visit note in the record.',
      at: v.signed_at ?? v.created_at,
    })),
    ...data.prescriptions.map(rx => ({
      id: `rx-${rx.id}`, kind: 'prescription' as const, title: 'Prescription signed',
      detail: rx.items.map(m => `${m.name} ${m.dose}, ${m.frequency}`).join('; ')
        || 'No medicines listed.',
      at: rx.created_at,
    })),
    ...data.results.map(r => ({
      id: `result-${r.id}`, kind: 'result' as const,
      title: `${r.lab_requests?.test_name ?? 'Lab result'} ${r.value}${r.unit ?? ''} delivered`,
      detail: `Issued by ${r.labs?.name ?? 'the lab'}` +
        (r.reference_range ? `, reference ${r.reference_range}` : '') +
        ', in the patient record.',
      at: r.issued_at,
    })),
  ];
}
function TimelineList({ data }: { data: TimelineData }) {
  return <TimelineDiagram events={timelineEvents(data)}
    emptyText="No signed visits or results yet. Signed visits, prescriptions and delivered lab results will appear here in order." />;
}

function LiveDoctor({ profile, say }: { profile: Profile; say: (m: string) => void }) {
  const patients = useLoad(doctorPatients, say);
  const results = useLoad(doctorResults, say);
  const overview = useLoad(doctorOverview, say);
  const [trendTest, setTrendTest] = useState('');
  const [section, setSection] = useState('patients');
  const [sel, setSel] = useState<PatientRow | null>(null);
  const [search, setSearch] = useState('');
  const [resultPatient, setResultPatient] = useState('all');
  const [resultSearch, setResultSearch] = useState('');
  const [consent, setConsent] = useState(false);
  const [recording, setRecording] = useState(false); const [secs, setSecs] = useState(0);
  const [transcript, setTranscript] = useState(''); const [note, setNote] = useState('');
  const [meds, setMeds] = useState<Med[]>([]); const [labTest, setLabTest] = useState('HbA1c');
  const [newMed, setNewMed] = useState<Med>({ name: '', dose: '', frequency: '' });
  const [busy, setBusy] = useState(false); const [done, setDone] = useState(false);
  const stream = useRef<MediaStream | null>(null);
  useEffect(() => { if (!recording) return; const t = setInterval(() => setSecs(x => x + 1), 1000); return () => clearInterval(t); }, [recording]);
  const patient = sel ?? patients.data?.[0] ?? null;
  const shown = (patients.data ?? []).filter(p =>
    p.full_name.toLowerCase().includes(search.trim().toLowerCase()));
  const pick = (p: PatientRow) => {
    setSel(p); setDone(false); setConsent(false);
    setTranscript(''); setNote(''); setMeds([]); setLabTest('HbA1c');
  };
  const startRec = async () => {
    try { stream.current = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { /* simulated */ }
    setSecs(0); setRecording(true);
  };
  const stopRec = () => {
    stream.current?.getTracks().forEach(t => t.stop()); setRecording(false);
    setTranscript(READY_TRANSCRIPT); setNote(READY_DRAFT.note);
    setMeds(READY_DRAFT.medicines); setLabTest(READY_DRAFT.labTest);
    say('Transcribed (demo transcript until Stage 3 AI). Audio is deleted in the proposed design.');
  };
  const sign = async () => {
    if (!patient) return;
    if (!consent) { say('Patient consent is required before signing.'); return; }
    if (!note.trim()) { say('The visit note is empty. Edit the draft before signing.'); return; }
    if (!labTest.trim()) { say('Enter the lab test to request, or it cannot be sent to the lab.'); return; }
    setBusy(true);
    try {
      const doctorRowId = await myDoctorRowId(profile.id);
      await signAndSendVisit({ doctorRowId, patientId: patient.id, transcript, note: note.trim(), meds, labTest: labTest.trim() });
      setDone(true); results.reload(); overview.reload();
      say(`Signed and sent to the lab for ${patient.full_name}. Nothing is sent unsigned.`);
    } catch (e) { say(readable(e instanceof Error ? e.message : 'Sign failed')); }
    finally { setBusy(false); }
  };
  const shownResults = (results.data ?? []).filter(r =>
    (resultPatient === 'all' || r.patient_id === resultPatient) &&
    `${r.patients?.full_name ?? ''} ${r.lab_requests?.test_name ?? ''}`
      .toLowerCase().includes(resultSearch.trim().toLowerCase()));
  const resultGroups = shownResults.reduce<{ id: string; name: string; rows: LabResultRow[] }[]>(
    (groups, r) => {
      const name = r.patients?.full_name
        ?? patients.data?.find(p => p.id === r.patient_id)?.full_name
        ?? 'Patient (sample data)';
      const g = groups.find(x => x.id === r.patient_id);
      if (g) g.rows.push(r); else groups.push({ id: r.patient_id, name, rows: [r] });
      return groups;
    }, []);
  const trendPatientId = resultPatient !== 'all' ? resultPatient : patient?.id;
  const trendRows = (results.data ?? []).filter(r => r.patient_id === trendPatientId);
  const trendTests = [...new Set(trendRows.map(r => r.lab_requests?.test_name ?? 'Lab result'))];
  const activeTrendTest = trendTests.includes(trendTest) ? trendTest : trendTests[0] ?? '';
  const trendPoints = trendRows
    .filter(r => (r.lab_requests?.test_name ?? 'Lab result') === activeTrendTest)
    .map(r => ({ at: r.issued_at, value: Number(r.value), unit: r.unit ?? '', ref: r.reference_range }));
  const trendPatientName = patients.data?.find(p => p.id === trendPatientId)?.full_name
    ?? trendRows[0]?.patients?.full_name ?? 'selected patient';
  const noPatient = <div className="card space-y-2">
    <p className="text-sm text-sky2-200">Choose a patient first. This section is for the selected patient.</p>
    <button type="button" className="btn-ghost text-sm" onClick={() => setSection('patients')}>
      Go to My Patients</button></div>;
  return (<>
    <h2 className="text-2xl font-bold">Doctor dashboard</h2>
    <SectionLayout label="Doctor sections" active={section} onSelect={setSection}
      context={<>Doctor workspace{patient
        ? <>, selected patient <b>{patient.full_name}</b></> : ''}, sample data</>} sections={[
      { id: 'patients', label: 'My Patients', badge: patients.data?.length ?? 0 },
      { id: 'record', label: 'Patient Record' },
      { id: 'results', label: 'Results', badge: results.data?.length ?? 0 },
      { id: 'visit', label: 'New Visit' },
    ]}>
    {section === 'patients' && <>
      <StatStrip stats={[
        { label: 'Consented patients', value: patients.data?.length ?? '…', note: 'sample data' },
        { label: 'Signed visits', value: overview.data?.signedVisits ?? '…' },
        { label: 'Pending lab requests', value: overview.data?.pendingRequests ?? '…' },
        { label: 'Delivered results', value: results.data?.length ?? '…' },
      ]} />
      {overview.error && <LoadError message={overview.error} onRetry={overview.reload} />}
      <div className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Choose from my patients (with active consent)</h3>
        <div className="flex gap-2">
          <button type="button" className="btn-ghost text-sm"
            onClick={() => { patients.reload(); say('Patient list refreshed.'); }}>Refresh</button>
          <AddPatientButton say={say} />
        </div>
      </div>
      <input className="input" type="search" placeholder="Search my patients by name…"
        aria-label="Search my patients" value={search} onChange={e => setSearch(e.target.value)} />
      {patients.data === null && (patients.error
        ? <LoadError message={patients.error} onRetry={patients.reload} />
        : <p className="text-sm text-sky2-200">Loading…</p>)}
      {patients.data?.length === 0 && <p className="text-sm text-sky2-200">
        No consented patients visible. A record appears only with active patient consent.</p>}
      {patients.data !== null && patients.data.length > 0 && shown.length === 0 &&
        <p className="text-sm text-sky2-200">No patients match “{search}”.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {shown.map(p => {
          const selected = patient?.id === p.id;
          return <button key={p.id} type="button" onClick={() => pick(p)} aria-pressed={selected}
            className={`text-left rounded-xl px-4 py-3 border transition ${selected
              ? 'bg-navy-700 ring-2 ring-sky2-400 border-sky2-400'
              : 'border-sky2-400/25 hover:bg-navy-700/60'}`}>
            <span className="font-semibold">{p.full_name}</span>
            {selected && <span className="ml-2 text-xs bg-sky2-400 text-navy-900 font-semibold rounded-full px-2 py-0.5">✓ Selected</span>}
            <span className="block text-xs text-baby mt-1">
              sample data{p.date_of_birth ? `, born ${p.date_of_birth}` : ''}, active consent</span>
          </button>;
        })}
      </div>
      {patient && <div className="space-y-2">
        <p className="text-sm text-sky2-200">
          Selected patient: <b>{patient.full_name}</b>. Patient Record,
          Results filter and New Visit use this patient.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-ghost text-sm" onClick={() => setSection('record')}>View record</button>
          <button type="button" className="btn-ghost text-sm"
            onClick={() => { setResultPatient(patient.id); setSection('results'); }}>View results</button>
          <button type="button" className="btn text-sm" onClick={() => setSection('visit')}>New visit</button>
        </div></div>}
      </div></>}
    {section === 'record' && (patient
      ? <div className="card space-y-3"><h3 className="font-semibold">Patient record: {patient.full_name}</h3>
          <Timeline key={`${patient.id}-${String(done)}`} patientId={patient.id} say={say} /></div>
      : noPatient)}
    {section === 'results' && <div className="space-y-5">
      <ChartCard title={activeTrendTest
          ? `${activeTrendTest} trend: ${trendPatientName}` : 'Result trend'}
        context="sample data, delivered results only">
        {trendTests.length > 1 && <label className="block text-sm mb-3 max-w-xs">Test
          <select className="input mt-1" value={activeTrendTest}
            onChange={e => setTrendTest(e.target.value)}>
            {trendTests.map(t => <option key={t} value={t}>{t}</option>)}
          </select></label>}
        <TrendChart title={`${activeTrendTest || 'Result'} for ${trendPatientName}`}
          unit={trendPoints[0]?.unit ?? ''}
          band={referenceBand(trendPoints[0]?.ref)}
          points={trendPoints} />
      </ChartCard>
      <div className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Results: all my patients ({shownResults.length})</h3>
        <button type="button" className="btn-ghost text-sm"
          onClick={() => { results.reload(); say('Results refreshed.'); }}>Refresh</button>
      </div>
      <div className="flex flex-wrap gap-2">
        <label className="text-sm flex-1 min-w-44">Patient
          <select className="input mt-1" value={resultPatient}
            onChange={e => setResultPatient(e.target.value)}>
            <option value="all">All my patients</option>
            {(patients.data ?? []).map(p => <option key={p.id} value={p.id}>{p.full_name}</option>)}
          </select></label>
        <label className="text-sm flex-1 min-w-44">Search test or patient
          <input className="input mt-1" type="search" placeholder="HbA1c, Sara…"
            value={resultSearch} onChange={e => setResultSearch(e.target.value)} /></label>
      </div>
      {results.data === null && (results.error
        ? <LoadError message={results.error} onRetry={results.reload} />
        : <p className="text-sm text-sky2-200">Loading results…</p>)}
      {results.data !== null && shownResults.length === 0 &&
        <p className="text-sm text-sky2-200">No results here yet. Delivered lab results for your
          consented patients appear in this one place.</p>}
      {resultGroups.map(g => <div key={g.id} className="space-y-2">
        <h4 className="font-semibold">{g.name}
          <span className="ml-2 text-xs text-baby">{g.rows.length} result{g.rows.length === 1 ? '' : 's'}, sample data</span></h4>
        {g.rows.map(r => <ResultCard key={r.id} result={r} patientName={g.name} />)}
      </div>)}
      </div></div>}
    {section === 'visit' && (patient ? <div className="card space-y-3"><h3 className="font-semibold">New visit: {patient.full_name}</h3>
      <label className="flex gap-2 items-center"><input type="checkbox" checked={consent}
        onChange={e => setConsent(e.target.checked)} /> Patient consents to recording and record access</label>
      {!recording
        ? <button className="btn" disabled={!consent || done} onClick={startRec}>● Record visit</button>
        : <div className="flex items-center gap-3"><span className="text-red-400 animate-pulse">●</span>
            <span>{String(Math.floor(secs / 60)).padStart(2, '0')}:{String(secs % 60).padStart(2, '0')}</span>
            <span className="flex gap-1 items-end h-6">{[0, 1, 2, 3, 4, 5].map(i =>
              <span key={i} className="wave-bar w-1.5 bg-sky2-400 rounded" style={{ height: 18, animationDelay: `${i * 0.12}s` }} />)}</span>
            <button className="btn" onClick={stopRec}>Stop &amp; transcribe</button></div>}
      {transcript && <><p className="text-sm"><b>Transcript:</b> {transcript}</p>
        <label className="block text-sm">AI draft note (edit before signing)
          <textarea className="input mt-1" rows={3} value={note} onChange={e => setNote(e.target.value)} /></label>
        <div><b className="text-sm">Prescription draft</b>
          {meds.map((m, i) => <p key={i} className="text-sm">{m.name} {m.dose}, {m.frequency}
            <button className="ml-2 text-sky2-300" onClick={() => setMeds(meds.filter((_, j) => j !== i))}>remove</button></p>)}
          <div className="flex flex-wrap gap-2 mt-2">
            <input className="input" placeholder="Medicine" value={newMed.name} onChange={e => setNewMed({ ...newMed, name: e.target.value })} />
            <input className="input" placeholder="Dose" value={newMed.dose} onChange={e => setNewMed({ ...newMed, dose: e.target.value })} />
            <input className="input" placeholder="Frequency" value={newMed.frequency} onChange={e => setNewMed({ ...newMed, frequency: e.target.value })} />
            <button className="btn-ghost" onClick={() => newMed.name && setMeds([...meds, newMed])}>Add</button></div></div>
        <label className="block text-sm">Lab request
          <input className="input mt-1" value={labTest} onChange={e => setLabTest(e.target.value)} /></label>
        <SignaturePad />
        <button className="btn" onClick={sign} disabled={busy || done}>
          {done ? 'Signed, sent to lab' : busy ? 'Signing…' : 'Sign & send'}</button>
        {!done && <p className="text-xs text-baby">Unsigned drafts are never sent.</p>}
        {done && <div className="rounded-xl px-3 py-2 bg-navy-700 ring-1 ring-emerald-300/50 space-y-2" role="status">
          <p className="text-sm">✓ Signed and sent to the lab for {patient.full_name}. The signed visit is in the
            Patient Record section; the lab result will appear there and in Results when delivered.</p>
          <button type="button" className="btn-ghost text-sm" onClick={() => {
            setDone(false); setConsent(false); setTranscript(''); setNote(''); setMeds([]); setLabTest('HbA1c');
          }}>Start another visit</button>
          <button type="button" className="btn-ghost text-sm ml-2"
            onClick={() => setSection('record')}>View patient record</button>
        </div>}</>}
    </div> : noPatient)}
    </SectionLayout>
  </>);
}

function LiveLab({ profile, say }: { profile: Profile; say: (m: string) => void }) {
  const reqs = useLoad(labRequests, say);
  const delivered = useLoad(labDeliveredResults, say);
  const [section, setSection] = useState('pending');
  const [patientFilter, setPatientFilter] = useState<string | null>(null);
  const [patientSearch, setPatientSearch] = useState('');
  const [selId, setSelId] = useState<string | null>(null);
  const [value, setValue] = useState('8.1'); const [file, setFile] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<{
    patientName: string; test: string; value: string; unit: string; at: string;
  } | null>(null);
  useEffect(() => subscribeLabRequestsLive(row => {
    say(`New lab request received live: ${row.test_name}`); reqs.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);
  const allPending = (reqs.data ?? []).filter(r => r.status !== 'delivered');
  const allDone = (reqs.data ?? []).filter(r => r.status === 'delivered');
  const pending = allPending.filter(r => !patientFilter || r.patient_id === patientFilter);
  const doneReqs = allDone.filter(r => !patientFilter || r.patient_id === patientFilter);
  const labPatientCount = new Set((reqs.data ?? []).map(r => r.patient_id)).size;
  const labPatients = [...new Map((reqs.data ?? []).map(r => [r.patient_id, {
    id: r.patient_id,
    name: r.patients?.full_name
      ?? delivered.data?.find(x => x.patient_id === r.patient_id)?.patients?.full_name
      ?? 'Patient (sample data)',
    pending: allPending.filter(x => x.patient_id === r.patient_id).length,
    delivered: allDone.filter(x => x.patient_id === r.patient_id).length,
  }])).values()].filter(p =>
    p.name.toLowerCase().includes(patientSearch.trim().toLowerCase()));
  const sel: LabRequestRow | null =
    reqs.data?.find(r => r.id === selId) ?? pending[0] ?? doneReqs[0] ?? null;
  const selResult: LabResultRow | undefined =
    delivered.data?.find(r => r.request_id === sel?.id);
  const refreshAll = () => { reqs.reload(); delivered.reload(); };
  const deliver = async () => {
    if (!sel || !profile.lab_id) { say('This lab account has no lab assigned in its profile.'); return; }
    if (!value.trim() || Number.isNaN(Number(value))) { say('Enter the result as a number, for example 8.1.'); return; }
    const patientName = sel.patients?.full_name ?? 'the patient';
    setBusy(true);
    try {
      const { statusUpdated, result } = await deliverResult({
        request: sel, labId: profile.lab_id, value: value.trim(), unit: '%',
        referenceRange: 'below 5.7%', reportPath: file || null,
      });
      setConfirmation({
        patientName, test: sel.test_name,
        value: result.value, unit: result.unit ?? '%', at: result.issued_at,
      });
      setSelId(sel.id); setSection('delivered');
      say(statusUpdated
        ? `Delivered ${sel.test_name} ${result.value}${result.unit ?? '%'} to ${patientName}, now visible in the patient record.`
        : `Delivered ${sel.test_name} ${result.value}${result.unit ?? '%'} to ${patientName}, visible in the patient record. Request status could not flip yet (needs migration 0005).`);
      refreshAll();
    } catch (e) { say(readable(e instanceof Error ? e.message : 'Deliver failed')); }
    finally { setBusy(false); }
  };
  const row = (r: LabRequestRow) => (
    <button key={r.id} type="button" onClick={() => setSelId(r.id)} aria-pressed={sel?.id === r.id}
      className={`block w-full text-left rounded-xl px-3 py-2 border ${sel?.id === r.id
        ? 'bg-navy-700 ring-2 ring-sky2-400 border-sky2-400' : 'border-sky2-400/25 hover:bg-navy-700/60'}`}>
      <b>{r.test_name}</b> for {r.patients?.full_name ?? 'patient (sample data)'}
      <span className="text-xs text-baby">, {r.status}, {when(r.created_at)}</span>
      {r.status !== 'delivered' && <> <span className="queue-age">{ageLabel(r.created_at)}</span></>}
    </button>);
  return (<>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-2xl font-bold">Lab</h2>
      <button type="button" className="btn-ghost text-sm"
        onClick={() => { refreshAll(); say('Lab sections refreshed.'); }}>Refresh</button>
    </div>
    <SectionLayout label="Lab sections" active={section} onSelect={setSection}
      context={<>Lab workspace, <b>{allPending.length} pending</b>,{' '}
        <b>{allDone.length} delivered</b>, {labPatientCount} patient{labPatientCount === 1 ? '' : 's'}, sample data</>} sections={[
      { id: 'pending', label: 'Pending Requests', badge: allPending.length },
      { id: 'delivered', label: 'Delivered Results', badge: allDone.length },
      { id: 'patients', label: 'Patients', badge: labPatientCount },
    ]}>
    <div className="grid gap-5 lg:grid-cols-2">
      <ChartCard title="Requests by status" context="this lab, sample data">
        <BarChart emptyText="No requests yet. Signed requests sent to this lab will be counted here."
          items={[
            { label: 'Pending', value: allPending.length, tone: 'sky' },
            { label: 'Delivered', value: allDone.length, tone: 'green' },
          ]} />
      </ChartCard>
      <ChartCard title="Requests by test" context="this lab, sample data">
        <BarChart emptyText="No requests yet, so there is no test mix to show."
          items={[...new Map((reqs.data ?? []).map(r => [r.test_name,
            (reqs.data ?? []).filter(x => x.test_name === r.test_name).length]))]
            .map(([label, value]) => ({ label, value, tone: 'navy' as const }))} />
      </ChartCard>
    </div>
    {patientFilter && section !== 'patients' && <div className="card flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm">Showing only <b>{labPatients.find(p => p.id === patientFilter)?.name ?? 'selected patient'}</b></p>
      <button type="button" className="btn-ghost text-sm" onClick={() => setPatientFilter(null)}>
        Show all patients</button></div>}
    {section === 'delivered' && confirmation && <div className="card ring-1 ring-emerald-300/60 space-y-1" role="status">
      <p className="font-semibold">✓ Delivered to the patient record</p>
      <p className="text-sm">{confirmation.test} <b className="text-sky2-300">
        {confirmation.value}{confirmation.unit}</b> for {confirmation.patientName},
        issued {when(confirmation.at)}. It is now visible in {confirmation.patientName}&rsquo;s
        record timeline and in Delivered Results here.</p>
    </div>}
    {section === 'pending' && <div className="card space-y-2">
      <h3 className="font-semibold">Pending requests ({pending.length})</h3>
      {reqs.data === null && (reqs.error
        ? <LoadError message={reqs.error} onRetry={refreshAll} />
        : <p className="text-sm text-sky2-200">Loading…</p>)}
      {reqs.data !== null && pending.length === 0 && <p className="text-sm text-sky2-200">
        No pending requests. Signed requests sent to this lab appear here live;
        delivered ones move to Delivered Results.</p>}
      {pending.map(row)}
    </div>}
    {section === 'pending' && sel && sel.status !== 'delivered' && <div className="card space-y-3">
      <h3 className="font-semibold">Deliver result: {sel.test_name} for {sel.patients?.full_name ?? 'patient (sample data)'}</h3>
      <p className="text-xs text-baby">sample data, status {sel.status}</p>
      <label className="block text-sm">Result value (%)<input className="input mt-1" inputMode="decimal" value={value}
        onChange={e => setValue(e.target.value)} /></label>
      <p className="text-sm text-sky2-200">Reference: below 5.7%</p>
      <label className="block text-sm">Report file (optional)<input type="file" className="block mt-1 text-sm" onChange={e => setFile(e.target.files?.[0]?.name ?? '')} /></label>
      {file && <p className="text-sm">Report: {file}</p>}
      <button className="btn" disabled={busy} onClick={deliver}>
        {busy ? 'Delivering…' : 'Upload & deliver result'}</button>
      <p className="text-xs text-sky2-200">After delivery the result appears in the patient&rsquo;s
        record timeline and in Delivered Results.</p>
    </div>}
    {section === 'delivered' && sel && sel.status === 'delivered' && <div className="card space-y-1 ring-1 ring-emerald-300/40">
      <h3 className="font-semibold">✓ Delivered: {sel.test_name} for {sel.patients?.full_name ?? 'patient (sample data)'}</h3>
      {selResult
        ? <p className="text-sm">Result <b className="text-sky2-300">{selResult.value}{selResult.unit ?? ''}</b>,
            issued {when(selResult.issued_at)}
            {selResult.reference_range ? ` (reference ${selResult.reference_range})` : ''}.
            Visible in the patient record.</p>
        : <p className="text-sm text-sky2-200">Delivered. Tap Refresh if the value has not loaded yet.</p>}
    </div>}
    {section === 'delivered' && <ChartCard title="Delivered values by test" context="sample data">
      <BarChart emptyText="Nothing delivered yet, so there are no values to compare."
        items={(delivered.data ?? [])
          .filter(r => !patientFilter || r.patient_id === patientFilter)
          .map(r => ({
            label: `${r.lab_requests?.test_name ?? 'Result'}, ${r.patients?.full_name ?? 'patient'}`,
            value: Number(r.value), note: r.unit ?? '', tone: 'green' as const,
          })).filter(i => Number.isFinite(i.value))} />
    </ChartCard>}
    {section === 'delivered' && <div className="card space-y-2">
      <h3 className="font-semibold">Delivered results ({doneReqs.length})</h3>
      {delivered.data === null && (delivered.error
        ? <LoadError message={delivered.error} onRetry={refreshAll} />
        : <p className="text-sm text-sky2-200">Loading delivered results…</p>)}
      {reqs.data !== null && doneReqs.length === 0 &&
        <p className="text-sm text-sky2-200">Nothing delivered yet. Results you deliver will be listed here in one place.</p>}
      {doneReqs.map(r => {
        const res = delivered.data?.find(x => x.request_id === r.id);
        return <button key={r.id} type="button" onClick={() => setSelId(r.id)} aria-pressed={sel?.id === r.id}
          className={`block w-full text-left rounded-xl px-3 py-2 border ${sel?.id === r.id
            ? 'bg-navy-700 ring-2 ring-sky2-400 border-sky2-400' : 'border-sky2-400/25 hover:bg-navy-700/60'}`}>
          ✓ <b>{r.test_name}</b> for {r.patients?.full_name ?? res?.patients?.full_name ?? 'patient (sample data)'}
          {res && <span>: <b className="text-sky2-300">{res.value}{res.unit ?? ''}</b></span>}
          <span className="text-xs text-baby">, delivered{res ? ` ${when(res.issued_at)}` : ''}, in patient record</span>
        </button>;
      })}
    </div>}
    {section === 'patients' && <div className="card space-y-3">
      <h3 className="font-semibold">Patients with requests at this lab</h3>
      <input className="input" type="search" placeholder="Search patients by name…"
        aria-label="Search lab patients" value={patientSearch}
        onChange={e => setPatientSearch(e.target.value)} />
      {reqs.data === null && (reqs.error
        ? <LoadError message={reqs.error} onRetry={refreshAll} />
        : <p className="text-sm text-sky2-200">Loading patients…</p>)}
      {reqs.data !== null && labPatients.length === 0 &&
        <p className="text-sm text-sky2-200">No patients match. Patients appear here when a signed
          request is sent to this lab.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {labPatients.map(p => <div key={p.id}
          className="rounded-xl px-4 py-3 border border-sky2-400/25">
          <b>{p.name}</b>
          <span className="block text-xs text-baby mt-1">sample data,
            {' '}{p.pending} pending, {p.delivered} delivered</span>
          <div className="flex flex-wrap gap-2 mt-2">
            <button type="button" className="btn-ghost text-sm"
              onClick={() => { setPatientFilter(p.id); setSection('pending'); }}>Pending</button>
            <button type="button" className="btn-ghost text-sm"
              onClick={() => { setPatientFilter(p.id); setSection('delivered'); }}>Delivered results</button>
          </div></div>)}
      </div>
    </div>}
    </SectionLayout>
  </>);
}

function PatientTrend({ results }: { results: LabResultRow[] }) {
  const [test, setTest] = useState('');
  const tests = [...new Set(results.map(r => r.lab_requests?.test_name ?? 'Lab result'))];
  const active = tests.includes(test) ? test : tests[0] ?? '';
  const rows = results.filter(r => (r.lab_requests?.test_name ?? 'Lab result') === active);
  return <ChartCard title={active ? `${active} trend` : 'Result trend'} context="sample data">
    {tests.length > 1 && <label className="block text-sm mb-3 max-w-xs">Test
      <select className="input mt-1" value={active} onChange={e => setTest(e.target.value)}>
        {tests.map(t => <option key={t} value={t}>{t}</option>)}
      </select></label>}
    <TrendChart title={`My ${active || 'result'}`} unit={rows[0]?.unit ?? ''}
      band={referenceBand(rows[0]?.reference_range)}
      points={rows.map(r => ({ at: r.issued_at, value: Number(r.value) }))} />
  </ChartCard>;
}

function LivePatient({ profile, say }: { profile: Profile; say: (m: string) => void }) {
  const me = useLoad(() => myPatientRow(profile.id), say);
  const [section, setSection] = useState('record');
  const record = useLoad(
    () => me.data ? patientTimeline(me.data.id)
      : Promise.resolve({ visits: [], prescriptions: [], results: [] }),
    say, [me.data?.id]);
  const doctors = useLoad(
    () => me.data ? myDoctors(me.data.id) : Promise.resolve([]), say, [me.data?.id]);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  useEffect(() => { if (record.data && me.data) setUpdatedAt(new Date()); }, [record.data, me.data]);
  useEffect(() => {
    if (!me.data) return;
    return subscribeRecordLive(me.data.id, table => {
      record.reload();
      say(table === 'lab_results'
        ? 'New lab result arrived in your record.' : 'Your record was updated.');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me.data?.id]);
  const [qr, setQr] = useState(''); const [hours, setHours] = useState(24);
  const [share, setShare] = useState<{ token: string; expires_at: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const shares = useLoad(() => me.data ? myShares(me.data.id) : Promise.resolve([]), say, [me.data?.id, share?.token]);
  const log = useLoad(() => me.data ? myAccessLog(me.data.id) : Promise.resolve([]), say, [me.data?.id]);
  const makeShare = async () => {
    if (!me.data) return;
    setBusy(true);
    try {
      const row = await createShare(me.data.id, hours);
      setShare(row);
      setQr(await QRCode.toDataURL(`${location.origin}/share/${row.token}`));
      say(`Share link created, expires in ${hours}h.`);
    } catch (e) { say(readable(e instanceof Error ? e.message : 'Share failed')); }
    finally { setBusy(false); }
  };
  if (!me.data) return <><h2 className="text-2xl font-bold">My record</h2>
    <div className="card text-sm text-sky2-200">{me.error
      ? <LoadError message={me.error} onRetry={me.reload} />
      : 'Loading your record…'}</div></>;
  const recordBar = <div className="flex flex-wrap items-center justify-between gap-2">
    <span className="text-xs text-sky2-200/70">
      {updatedAt ? `Updated ${updatedAt.toLocaleTimeString()}` : 'Loading…'}</span>
    <button type="button" className="btn-ghost text-sm"
      onClick={() => { record.reload(); say('Record refreshed.'); }}>Refresh</button></div>;
  const recordState = record.data === null
    ? (record.error
        ? <LoadError message={record.error} onRetry={record.reload} />
        : <p className="text-sm text-sky2-200">Loading…</p>)
    : null;
  return (<><h2 className="text-2xl font-bold">My record: {me.data.full_name}</h2>
    <SectionLayout label="Patient sections" active={section} onSelect={setSection}
      context={<>Your record, <b>{me.data.full_name}</b>. You control consent and sharing, sample data</>} sections={[
      { id: 'record', label: 'My Record', badge: record.data
        ? record.data.visits.length + record.data.results.length : 0 },
      { id: 'results', label: 'My Results', badge: record.data?.results.length ?? 0 },
      { id: 'prescriptions', label: 'My Prescriptions', badge: record.data?.prescriptions.length ?? 0 },
      { id: 'doctors', label: 'My Doctors', badge: doctors.data?.length ?? 0 },
      { id: 'sharing', label: 'Sharing', badge: (shares.data ?? [])
        .filter(sh => !sh.revoked_at && +new Date(sh.expires_at) > Date.now()).length },
    ]}>
    {section === 'record' && <div className="card space-y-2">
      <h3 className="font-semibold">Timeline: {me.data.full_name}</h3>
      <p className="text-xs text-sky2-200">New lab results appear here automatically; use Refresh if you are waiting for one.</p>
      {recordBar}
      {recordState ?? (record.data && <TimelineList data={record.data} />)}
    </div>}
    {section === 'results' && <div className="space-y-5">
      <PatientTrend results={record.data?.results ?? []} />
      <div className="card space-y-3">
      <h3 className="font-semibold">My results ({record.data?.results.length ?? 0})</h3>
      {recordBar}
      {recordState}
      {record.data !== null && record.data.results.length === 0 &&
        <p className="text-sm text-sky2-200">No results yet. Lab results delivered to your record appear here in one place.</p>}
      {record.data?.results.map(r =>
        <ResultCard key={r.id} result={r} patientName={me.data!.full_name} />)}
      </div></div>}
    {section === 'prescriptions' && <div className="card space-y-3">
      <h3 className="font-semibold">My prescriptions</h3>
      {recordBar}
      {recordState}
      {record.data !== null && record.data.prescriptions.length === 0 &&
        <p className="text-sm text-sky2-200">No signed prescriptions yet.</p>}
      {record.data?.prescriptions.map(rx =>
        <div key={rx.id} className="rounded-xl px-4 py-3 border border-sky2-400/25 bg-navy-900/40 space-y-1">
          {rx.items.length
            ? rx.items.map((m, i) => <p key={i} className="text-sm"><b>{m.name}</b> {m.dose}, {m.frequency}</p>)
            : <p className="text-sm text-sky2-200">No medicines listed.</p>}
          <p className="text-xs text-baby">Signed prescription, {when(rx.created_at)}, sample data</p>
        </div>)}
    </div>}
    {section === 'doctors' && <div className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">My doctors</h3>
        <button type="button" className="btn-ghost text-sm"
          onClick={() => { doctors.reload(); say('Doctors refreshed.'); }}>Refresh</button>
      </div>
      {doctors.data === null && (doctors.error
        ? <LoadError message={doctors.error} onRetry={doctors.reload} />
        : <p className="text-sm text-sky2-200">Loading doctors…</p>)}
      {doctors.data !== null && doctors.data.length === 0 &&
        <p className="text-sm text-sky2-200">No doctors with active consent yet.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {doctors.data?.map(c => <div key={c.id}
          className="rounded-xl px-4 py-3 border border-sky2-400/25">
          <b>{c.doctors?.full_name ?? 'Doctor (sample data)'}</b>
          <span className="block text-xs text-baby mt-1">
            {c.doctors?.clinics?.name ?? 'Clinic not listed'}, active consent since {when(c.granted_at)}, sample data</span>
        </div>)}
      </div>
      <p className="text-sm text-sky2-200">Only doctors with your active consent can see your record.</p>
    </div>}
    {section === 'sharing' && <div className="space-y-5">
      <StatStrip stats={[
        { label: 'Active shares', note: 'sample data',
          value: (shares.data ?? []).filter(sh =>
            !sh.revoked_at && +new Date(sh.expires_at) > Date.now()).length },
        { label: 'Revoked or expired',
          value: (shares.data ?? []).filter(sh =>
            sh.revoked_at || +new Date(sh.expires_at) <= Date.now()).length },
        { label: 'Access log entries', value: log.data?.length ?? '…' },
        { label: 'Doctors with consent', value: doctors.data?.length ?? '…' },
      ]} />
      <ChartCard title="Record accesses by action" context="access log, sample data">
        <BarChart emptyText="No accesses logged yet. Every view through a share will be counted here."
          items={[...new Map((log.data ?? []).map(a => [a.action,
            (log.data ?? []).filter(x => x.action === a.action).length]))]
            .map(([label, value]) => ({ label, value, tone: 'navy' as const }))} />
      </ChartCard>
      <div className="card space-y-3"><h3 className="font-semibold">Share my record</h3>
      <div className="flex gap-2">{[1, 24, 168].map(h =>
        <button key={h} className={hours === h ? 'btn' : 'btn-ghost'} onClick={() => setHours(h)}>
          {h === 168 ? '7 days' : `${h}h`}</button>)}</div>
      <button className="btn" disabled={busy} onClick={makeShare}>{busy ? 'Creating…' : 'Create QR share'}</button>
      {qr && share && <div className="space-y-2" role="status">
        <p className="text-sm rounded-xl px-3 py-2 bg-navy-700 ring-1 ring-emerald-300/50">
          ✓ Share created. Anyone with this QR/link can view until it expires; every view is logged below.</p>
        <img src={qr} alt="Share QR code" className="rounded-xl w-44" />
        <p className="text-sm break-all">{location.origin}/share/{share.token}</p>
        <p className="text-xs text-baby">Expires {when(share.expires_at)}</p>
        <button type="button" className="btn-ghost text-sm" onClick={async () => {
          try { await navigator.clipboard.writeText(`${location.origin}/share/${share.token}`); say('Share link copied.'); }
          catch { say('Copy failed. Select the link text and copy it manually.'); }
        }}>Copy share link</button></div>}
      <div><b className="text-sm">My shares</b>
        {shares.data === null && (shares.error
          ? <LoadError message={shares.error} onRetry={shares.reload} />
          : <p className="text-sm text-sky2-200">Loading shares…</p>)}
        {shares.data !== null && shares.data.length === 0 &&
          <p className="text-sm text-sky2-200">No shares yet. Create a QR share above.</p>}</div>
      {!!shares.data?.length && <div>
        {shares.data.map(sh => <p key={sh.id} className="text-sm break-all">
          …{sh.token.slice(-6)}, expires {when(sh.expires_at)}{sh.revoked_at ? ', revoked' : ''}
          {!sh.revoked_at && <button type="button" className="ml-2 text-sky2-300 underline"
            onClick={async () => {
              try { await revokeShare(sh.id); say('Share revoked.'); shares.reload(); }
              catch (e) { say(readable(e instanceof Error ? e.message : 'Revoke failed')); }
            }}>revoke</button>}</p>)}</div>}
      <div><b className="text-sm">Access log</b>
        {log.data === null
          ? (log.error
              ? <LoadError message={log.error} onRetry={log.reload} />
              : <p className="text-sm text-sky2-200">Loading access log…</p>)
          : log.data.length
            ? log.data.map(a => <p key={a.id} className="text-sm">{a.actor}, {a.action}, {when(a.created_at)}</p>)
            : <p className="text-sm text-sky2-200">No accesses logged yet.</p>}</div>
      </div></div>}
    </SectionLayout></>);
}

// ---------------- Sign up approval + Admin ----------------

function PendingApproval({ profile, toast, say, onRefresh, onSignOut }: {
  profile: Profile; toast: string; say: (m: string) => void;
  onRefresh: () => Promise<void>; onSignOut: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const rejected = profile.status === 'rejected';
  return <div className="min-h-dvh grid place-items-center p-5">
    <div className="card max-w-md w-full space-y-4">
      <Logo size={44} />
      <h1 className="text-2xl font-bold">
        {rejected ? 'Account not approved' : 'Waiting for admin approval'}</h1>
      <p className="text-sm" style={{ color: 'var(--muted)' }}>
        {rejected
          ? `${profile.display_name}, this ${profile.role} account was not approved, so it cannot see any MedLink record. If this is a mistake, contact the MedLink admin and sign up again with the correct details.`
          : `${profile.display_name}, your ${profile.role} account is created and waiting for an admin to approve it. Until then it cannot see any patient record. This protects patients: only approved doctors and labs join the loop.`}
      </p>
      <p className="text-sm">
        Status: <span className={`status-chip is-${profile.status}`}>{profile.status}</span>
        <span className="block text-xs mt-2" style={{ color: 'var(--muted)' }}>
          Sample data only. No diagnosis or drug recommendations.</span>
      </p>
      <div className="flex flex-wrap gap-2">
        {!rejected && <button type="button" className="btn" disabled={busy}
          onClick={async () => {
            setBusy(true);
            await onRefresh();
            setBusy(false);
            say('Status checked. If an admin just approved you, your workspace opens now.');
          }}>{busy ? 'Checking…' : 'Check approval status'}</button>}
        <button type="button" className="btn-ghost" onClick={onSignOut}>Sign out</button>
      </div>
      {toast && <p className="text-sm font-medium" role="status">{toast}</p>}
    </div>
  </div>;
}

function StatusChip({ status }: { status: string }) {
  return <span className={`status-chip is-${status}`}>{status}</span>;
}

function LiveAdmin({ profile, say }: { profile: Profile; say: (m: string) => void }) {
  const [section, setSection] = useState('overview');
  const overview = useLoad(adminOverview, say);
  const profiles = useLoad(adminProfiles, say);
  const clinics = useLoad(adminClinics, say);
  const labs = useLoad(adminLabs, say);
  const activity = useLoad(adminActivity, say);
  const [clinicFor, setClinicFor] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState('');
  const [newClinic, setNewClinic] = useState('');
  const [newLab, setNewLab] = useState('');
  const pending = (profiles.data ?? []).filter(p => p.status === 'pending');
  const refreshAll = () => {
    overview.reload(); profiles.reload(); clinics.reload(); labs.reload(); activity.reload();
  };
  const act = async (p: Profile, kind: 'approve' | 'reject') => {
    setBusyId(p.id);
    try {
      if (kind === 'approve') {
        await approveProfile({ adminId: profile.id, profile: p, clinicId: clinicFor[p.id] || null });
        say(`Approved ${p.display_name} as ${p.role}. They can sign in and use MedLink now.`);
      } else {
        await rejectProfile({ adminId: profile.id, profile: p });
        say(`Rejected ${p.display_name}. The account cannot see any record.`);
      }
      refreshAll();
    } catch (e) { say(readable(e instanceof Error ? e.message : 'Admin action failed')); }
    finally { setBusyId(''); }
  };
  const addPlace = async (kind: 'clinic' | 'lab') => {
    const name = (kind === 'clinic' ? newClinic : newLab).trim();
    if (name.length < 2) { say(`Enter the ${kind} name first.`); return; }
    setBusyId(kind);
    try {
      if (kind === 'clinic') { await addClinic(profile.id, name); setNewClinic(''); }
      else { await addLab(profile.id, name); setNewLab(''); }
      say(`Added ${kind}: ${name}.`);
      refreshAll();
    } catch (e) { say(readable(e instanceof Error ? e.message : `Add ${kind} failed`)); }
    finally { setBusyId(''); }
  };
  const o = overview.data;
  const loadState = (err: string, retry: () => void, label: string) =>
    err ? <LoadError message={err} onRetry={retry} />
      : <p className="text-sm text-sky2-200">Loading {label}…</p>;
  return (<>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-2xl font-bold">Admin</h2>
      <button type="button" className="btn-ghost text-sm"
        onClick={() => { refreshAll(); say('Admin sections refreshed.'); }}>Refresh</button>
    </div>
    <SectionLayout label="Admin sections" active={section} onSelect={setSection}
      context={<>Admin workspace, <b>{pending.length} waiting for approval</b>, sample data</>}
      sections={[
        { id: 'overview', label: 'Overview' },
        { id: 'approvals', label: 'Approvals', badge: pending.length },
        { id: 'users', label: 'Users', badge: profiles.data?.length ?? 0 },
        { id: 'places', label: 'Clinics & Labs' },
        { id: 'activity', label: 'Activity' },
      ]}>
    {section === 'overview' && <div className="space-y-5">
      {!o && loadState(overview.error, overview.reload, 'overview counts')}
      {o && <>
        <StatStrip stats={[
          { label: 'Patients', value: o.patients, note: 'sample data' },
          { label: 'Doctors', value: o.doctors },
          { label: 'Labs', value: o.labs },
          { label: 'Clinics', value: o.clinics },
        ]} />
        <StatStrip stats={[
          { label: 'Signed visits', value: o.visitsSigned, note: 'nothing sent unsigned' },
          { label: 'Draft visits', value: o.visitsDraft },
          { label: 'Active shares', value: o.sharesActive },
          { label: 'Waiting approval', value: o.pendingApprovals },
        ]} />
        <div className="grid gap-5 lg:grid-cols-2">
          <ChartCard title="Lab requests by status" context="all labs, sample data">
            <BarChart emptyText="No lab requests yet. Signed requests will be counted here."
              items={[
                { label: 'Pending', value: o.requestsPending, tone: 'sky' },
                { label: 'Delivered', value: o.requestsDelivered, tone: 'green' },
              ]} />
          </ChartCard>
          <ChartCard title="Accounts by role" context="profiles, sample data">
            <BarChart emptyText="No accounts yet."
              items={(['patient', 'doctor', 'lab', 'admin'] as const).map(r => ({
                label: `${r[0].toUpperCase()}${r.slice(1)}`,
                value: (profiles.data ?? []).filter(p => p.role === r).length,
                tone: r === 'admin' ? 'green' as const : 'navy' as const,
              }))} />
          </ChartCard>
        </div>
      </>}
    </div>}
    {section === 'approvals' && <div className="card space-y-3">
      <h3 className="font-semibold">Waiting for approval ({pending.length})</h3>
      <p className="text-sm text-sky2-200">Doctor and lab sign ups land here.
        Approving creates their doctor or lab record and opens their workspace.</p>
      {profiles.data === null && loadState(profiles.error, profiles.reload, 'approvals')}
      {profiles.data !== null && pending.length === 0 &&
        <p className="text-sm text-sky2-200">Nobody is waiting. New doctor and lab sign ups appear here.</p>}
      {pending.map(p => <div key={p.id}
        className="rounded-xl px-4 py-3 border border-sky2-400/25 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <b>{p.display_name}</b>
          <span className="flex items-center gap-2">
            <span className="status-chip">{p.role}</span><StatusChip status={p.status} /></span>
        </div>
        <p className="text-xs text-baby">Signed up {p.created_at ? when(p.created_at) : 'recently'}, sample data</p>
        {p.role === 'doctor' && <label className="block text-sm max-w-sm">Clinic (optional)
          <select className="input mt-1" value={clinicFor[p.id] ?? ''}
            onChange={e => setClinicFor({ ...clinicFor, [p.id]: e.target.value })}>
            <option value="">No clinic yet</option>
            {(clinics.data ?? []).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn text-sm" disabled={busyId === p.id}
            onClick={() => act(p, 'approve')}>
            {busyId === p.id ? 'Working…' : `Approve ${p.role}`}</button>
          <button type="button" className="btn-ghost text-sm" disabled={busyId === p.id}
            onClick={() => act(p, 'reject')}>Reject</button>
        </div>
      </div>)}
    </div>}
    {section === 'users' && <div className="card space-y-3">
      <h3 className="font-semibold">Users ({profiles.data?.length ?? 0})</h3>
      {profiles.data === null && loadState(profiles.error, profiles.reload, 'users')}
      {profiles.data !== null && profiles.data.length === 0 &&
        <p className="text-sm text-sky2-200">No user profiles yet.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {(profiles.data ?? []).map(p => <div key={p.id}
          className="rounded-xl px-4 py-3 border border-sky2-400/25">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <b>{p.display_name}</b><StatusChip status={p.status} />
          </div>
          <span className="block text-xs text-baby mt-1 capitalize">
            {p.role}{p.created_at ? `, joined ${when(p.created_at)}` : ''}, sample data</span>
        </div>)}
      </div>
    </div>}
    {section === 'places' && <div className="grid gap-5 lg:grid-cols-2 items-start">
      <div className="card space-y-3">
        <h3 className="font-semibold">Clinics ({clinics.data?.length ?? 0})</h3>
        {clinics.data === null && loadState(clinics.error, clinics.reload, 'clinics')}
        {clinics.data !== null && clinics.data.length === 0 &&
          <p className="text-sm text-sky2-200">No clinics yet. Add the first one below.</p>}
        {(clinics.data ?? []).map(c => <p key={c.id} className="text-sm">
          <b>{c.name}</b> <span className="text-xs text-baby">since {when(c.created_at)}</span></p>)}
        <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); void addPlace('clinic'); }}>
          <label className="sr-only" htmlFor="new-clinic">New clinic name</label>
          <input id="new-clinic" className="input flex-1 min-w-44" placeholder="Clinic name"
            value={newClinic} onChange={e => setNewClinic(e.target.value)} />
          <button type="submit" className="btn" disabled={busyId === 'clinic'}>
            {busyId === 'clinic' ? 'Adding…' : 'Add clinic'}</button>
        </form>
      </div>
      <div className="card space-y-3">
        <h3 className="font-semibold">Labs ({labs.data?.length ?? 0})</h3>
        {labs.data === null && loadState(labs.error, labs.reload, 'labs')}
        {labs.data !== null && labs.data.length === 0 &&
          <p className="text-sm text-sky2-200">No labs yet. Add the first one below.</p>}
        {(labs.data ?? []).map(l => <p key={l.id} className="text-sm">
          <b>{l.name}</b> <span className="text-xs text-baby">since {when(l.created_at)}</span></p>)}
        <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); void addPlace('lab'); }}>
          <label className="sr-only" htmlFor="new-lab">New lab name</label>
          <input id="new-lab" className="input flex-1 min-w-44" placeholder="Lab name"
            value={newLab} onChange={e => setNewLab(e.target.value)} />
          <button type="submit" className="btn" disabled={busyId === 'lab'}>
            {busyId === 'lab' ? 'Adding…' : 'Add lab'}</button>
        </form>
      </div>
    </div>}
    {section === 'activity' && <div className="grid gap-5 lg:grid-cols-2 items-start">
      <div className="card space-y-2">
        <h3 className="font-semibold">Admin audit log</h3>
        {activity.data === null && loadState(activity.error, activity.reload, 'activity')}
        {activity.data !== null && activity.data.audit.length === 0 &&
          <p className="text-sm text-sky2-200">No admin actions logged yet. Approvals and new clinics or labs are recorded here.</p>}
        {activity.data?.audit.map(a => <p key={a.id} className="text-sm">
          {a.action.replaceAll('_', ' ')}{a.entity ? `, ${a.entity}` : ''}
          <span className="block text-xs text-baby">{when(a.created_at)}</span></p>)}
      </div>
      <div className="card space-y-2">
        <h3 className="font-semibold">Record access log</h3>
        {activity.data === null && loadState(activity.error, activity.reload, 'access log')}
        {activity.data !== null && activity.data.access.length === 0 &&
          <p className="text-sm text-sky2-200">No record accesses logged yet. Views through patient shares are recorded here.</p>}
        {activity.data?.access.map(a => <p key={a.id} className="text-sm">
          {a.actor}, {a.action}
          <span className="block text-xs text-baby">{when(a.created_at)}</span></p>)}
      </div>
    </div>}
    </SectionLayout>
  </>);
}

type DemoUser = { id: string; name: string; role: string; status: string };
function DemoAdmin({ s, say }: { s: State; say: (m: string) => void }) {
  const [section, setSection] = useState('overview');
  const [users, setUsers] = useState<DemoUser[]>([
    { id: 'u1', name: 'Sara Sample', role: 'patient', status: 'active' },
    { id: 'u2', name: 'Omar Sample', role: 'patient', status: 'active' },
    { id: 'u3', name: 'Hana Sample', role: 'patient', status: 'active' },
    { id: 'u4', name: 'Dr Sample', role: 'doctor', status: 'active' },
    { id: 'u5', name: 'Sample Lab', role: 'lab', status: 'active' },
    { id: 'u6', name: 'Dr New Sample', role: 'doctor', status: 'pending' },
    { id: 'u7', name: 'New Lab Sample', role: 'lab', status: 'pending' },
  ]);
  const [clinics, setClinics] = useState(['Sample Clinic']);
  const [labs, setLabs] = useState(['Sample Lab']);
  const [newClinic, setNewClinic] = useState('');
  const [newLab, setNewLab] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const pending = users.filter(u => u.status === 'pending');
  const decide = (u: DemoUser, status: 'active' | 'rejected') => {
    setUsers(users.map(x => x.id === u.id ? { ...x, status } : x));
    setLog([`${status === 'active' ? 'Approved' : 'Rejected'} ${u.name} (${u.role}), ${new Date().toLocaleTimeString()}`, ...log]);
    say(status === 'active'
      ? `Approved ${u.name} as ${u.role} (demo).`
      : `Rejected ${u.name} (demo).`);
  };
  const addDemoPlace = (kind: 'clinic' | 'lab') => {
    const name = (kind === 'clinic' ? newClinic : newLab).trim();
    if (name.length < 2) { say(`Enter the ${kind} name first.`); return; }
    if (kind === 'clinic') { setClinics([...clinics, name]); setNewClinic(''); }
    else { setLabs([...labs, name]); setNewLab(''); }
    setLog([`Added ${kind}: ${name}, ${new Date().toLocaleTimeString()}`, ...log]);
    say(`Added ${kind}: ${name} (demo).`);
  };
  return (<>
    <h2 className="text-2xl font-bold">Admin</h2>
    <SectionLayout label="Admin sections" active={section} onSelect={setSection}
      context={<>Admin workspace, <b>{pending.length} waiting for approval</b>, demo sample data</>}
      sections={[
        { id: 'overview', label: 'Overview' },
        { id: 'approvals', label: 'Approvals', badge: pending.length },
        { id: 'users', label: 'Users', badge: users.length },
        { id: 'places', label: 'Clinics & Labs' },
        { id: 'activity', label: 'Activity', badge: log.length },
      ]}>
    {section === 'overview' && <div className="space-y-5">
      <StatStrip stats={[
        { label: 'Patients', value: users.filter(u => u.role === 'patient').length, note: 'sample data' },
        { label: 'Doctors', value: users.filter(u => u.role === 'doctor' && u.status === 'active').length },
        { label: 'Labs', value: labs.length },
        { label: 'Clinics', value: clinics.length },
      ]} />
      <StatStrip stats={[
        { label: 'Signed visits', value: s.visit.status === 'signed' ? 1 : 0, note: 'demo session' },
        { label: 'Active shares', value: s.share ? 1 : 0 },
        { label: 'Waiting approval', value: pending.length },
        { label: 'Access log entries', value: s.accessLog.length },
      ]} />
      <div className="grid gap-5 lg:grid-cols-2">
        <ChartCard title="Lab requests by status" context="demo session, sample data">
          <BarChart emptyText="No lab requests yet in this demo session. Sign a visit as the doctor first."
            items={[
              { label: 'Pending', value: s.request && !s.result ? 1 : 0, tone: 'sky' },
              { label: 'Delivered', value: s.result ? 1 : 0, tone: 'green' },
            ]} />
        </ChartCard>
        <ChartCard title="Accounts by role" context="demo sample data">
          <BarChart emptyText="No accounts yet."
            items={['patient', 'doctor', 'lab'].map(r => ({
              label: `${r[0].toUpperCase()}${r.slice(1)}`,
              value: users.filter(u => u.role === r).length, tone: 'navy' as const,
            }))} />
        </ChartCard>
      </div>
    </div>}
    {section === 'approvals' && <div className="card space-y-3">
      <h3 className="font-semibold">Waiting for approval ({pending.length})</h3>
      {pending.length === 0 &&
        <p className="text-sm text-sky2-200">Nobody is waiting. New doctor and lab sign ups appear here.</p>}
      {pending.map(u => <div key={u.id}
        className="rounded-xl px-4 py-3 border border-sky2-400/25 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <b>{u.name}</b>
          <span className="flex items-center gap-2">
            <span className="status-chip">{u.role}</span><StatusChip status={u.status} /></span>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn text-sm" onClick={() => decide(u, 'active')}>
            Approve {u.role}</button>
          <button type="button" className="btn-ghost text-sm" onClick={() => decide(u, 'rejected')}>
            Reject</button>
        </div>
      </div>)}
    </div>}
    {section === 'users' && <div className="card space-y-3">
      <h3 className="font-semibold">Users ({users.length})</h3>
      <div className="grid gap-2 sm:grid-cols-2">
        {users.map(u => <div key={u.id}
          className="rounded-xl px-4 py-3 border border-sky2-400/25">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <b>{u.name}</b><StatusChip status={u.status} />
          </div>
          <span className="block text-xs text-baby mt-1 capitalize">{u.role}, sample data</span>
        </div>)}
      </div>
    </div>}
    {section === 'places' && <div className="grid gap-5 lg:grid-cols-2 items-start">
      <div className="card space-y-3">
        <h3 className="font-semibold">Clinics ({clinics.length})</h3>
        {clinics.map(c => <p key={c} className="text-sm"><b>{c}</b></p>)}
        <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); addDemoPlace('clinic'); }}>
          <label className="sr-only" htmlFor="demo-new-clinic">New clinic name</label>
          <input id="demo-new-clinic" className="input flex-1 min-w-44" placeholder="Clinic name"
            value={newClinic} onChange={e => setNewClinic(e.target.value)} />
          <button type="submit" className="btn">Add clinic</button>
        </form>
      </div>
      <div className="card space-y-3">
        <h3 className="font-semibold">Labs ({labs.length})</h3>
        {labs.map(l => <p key={l} className="text-sm"><b>{l}</b></p>)}
        <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); addDemoPlace('lab'); }}>
          <label className="sr-only" htmlFor="demo-new-lab">New lab name</label>
          <input id="demo-new-lab" className="input flex-1 min-w-44" placeholder="Lab name"
            value={newLab} onChange={e => setNewLab(e.target.value)} />
          <button type="submit" className="btn">Add lab</button>
        </form>
      </div>
    </div>}
    {section === 'activity' && <div className="grid gap-5 lg:grid-cols-2 items-start">
      <div className="card space-y-2">
        <h3 className="font-semibold">Admin audit log</h3>
        {log.length === 0 &&
          <p className="text-sm text-sky2-200">No admin actions yet in this demo. Approvals and new clinics or labs are recorded here.</p>}
        {log.map((a, i) => <p key={i} className="text-sm">{a}</p>)}
      </div>
      <div className="card space-y-2">
        <h3 className="font-semibold">Record access log</h3>
        {s.accessLog.length === 0 &&
          <p className="text-sm text-sky2-200">No record accesses logged yet in this demo session.</p>}
        {s.accessLog.map((a, i) => <p key={i} className="text-sm">{a}</p>)}
      </div>
    </div>}
    </SectionLayout>
  </>);
}
