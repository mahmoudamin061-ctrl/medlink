import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import Logo from './components/Logo';
import {
  ChartCard, StatStrip, BarChart, TrendChart, TimelineDiagram,
  referenceBand, ageLabel, type TimelineEvent,
} from './components/charts';
import { clinicReception, labTechnician, patientPhone } from './photos';
import { SignDiagram, LabDiagram, RecordDiagram, ShareDiagram } from './components/journey';
import {
  LAB_CATALOG, catalogFor, FlagChip, Skeleton, SearchPalette, Notifications,
  ConfirmDialog, PrintSheet, printSheet, downloadCsv, turnaroundLabel, deltaLabel,
  IssuedBy, PrescriptionSheet, PATIENT_STRINGS, type PatientLang,
  type SearchItem, type Notice,
} from './components/extras';
import { READY_TRANSCRIPT, READY_DRAFT, type Role } from './lib/demo';
import { supabase, supabaseConfigured, signIn } from './lib/supabase';
import { canSendToLab, signVisit, sendLabRequest } from './lib/rules.js';
import {
  fetchProfile, ensureProfile, signUpAccount,
  myDoctorRowId, myPatientRow, doctorPatients, patientTimeline,
  doctorResults, doctorOverview, myDoctors,
  signAndSendVisit, labRequests, labDeliveredResults, deliverResult,
  subscribeLabRequestsLive, subscribeRecordLive,
  createShare, revokeShare, myShares, myAccessLog, readable,
  doctorDirectory, myConsents, grantConsent, revokeConsent,
  updateMyHealth, logVisitConsent, createCorrection, myCorrections,
  adminCorrections, resolveCorrection,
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

/** Offline banner: appears when the connection drops, clears on reconnect. */
function OfflineBanner() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  if (online) return null;
  return <div className="offline-banner" role="alert">
    You are offline. MedLink needs a connection for live records, so changes will not save until you reconnect.
  </div>;
}

export default function App() {
  const [role, setRole] = useState<Role | null>(null);          // demo mode only
  const [profile, setProfile] = useState<Profile | null>(null); // live session
  const [checking, setChecking] = useState(supabaseConfigured);
  const [profileError, setProfileError] = useState('');
  const [s, setS] = useState<State>(initial);
  const [toasts, setToasts] = useState<{ id: number; text: string }[]>([]);
  const say = (m: string) => {
    const id = Date.now() + Math.random();
    setToasts(t => [...t.slice(-2), { id, text: m }]);
    setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 5200);
  };
  const toast = toasts[toasts.length - 1]?.text ?? '';
  const [installEvent, setInstallEvent] = useState<Event | null>(null);
  // Session timeout warning after 30 minutes without activity.
  useEffect(() => {
    if (!profile && !role) return;
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => say(
        'You have been inactive for 30 minutes. For patient privacy, sign out when you finish.'),
        30 * 60_000);
    };
    const events = ['pointerdown', 'keydown', 'touchstart'] as const;
    events.forEach(e => window.addEventListener(e, arm, { passive: true }));
    arm();
    return () => { clearTimeout(timer); events.forEach(e => window.removeEventListener(e, arm)); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id, role]);
  useEffect(() => {
    const onPrompt = (e: Event) => { e.preventDefault(); setInstallEvent(e); };
    window.addEventListener('beforeinstallprompt', onPrompt);
    return () => window.removeEventListener('beforeinstallprompt', onPrompt);
  }, []);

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

  if (checking) return (
    <div className="loading-screen on-navy" role="status" aria-label="Loading MedLink">
      <div className="loading-inner">
        <Logo size={52} />
        <p>Loading your connected record…</p>
        <div className="loading-bar" aria-hidden="true"><span /></div>
      </div>
    </div>);
  if (!role && !profile && profileError) return (
    <div className="min-h-dvh grid place-items-center p-5"><div className="card max-w-md w-full space-y-3">
      <Logo size={44} /><h1 className="text-xl font-bold">Signed in, but your profile could not load</h1>
      <p className="text-sm" style={{ color: 'var(--danger)' }}>{profileError}</p>
      <p className="text-sm" style={{ color: 'var(--muted)' }}>This usually means the account has no MedLink profile yet, or the connection dropped. Try again, or sign out and sign in with another account.</p>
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
      <OfflineBanner />
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className="app-header on-navy flex flex-wrap items-center justify-between gap-2 px-5 py-3 sticky top-0 z-10">
        <Logo /><div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="capitalize">{profile ? `${profile.display_name}, ${liveRole}` : `${role}, demo account`}</span>
          <span className="mode-chip">{profile ? 'Live, sample data' : 'Demo mode, sample data'}</span>
          {installEvent && <button className="btn-ghost" onClick={async () => {
            const ev = installEvent as Event & { prompt: () => Promise<void> };
            await ev.prompt(); setInstallEvent(null);
          }}>Install app</button>}
          <button className="btn-ghost" onClick={signOut}>Sign out</button>
        </div></header>
      <main id="main-content" className="shell-main max-w-6xl mx-auto px-4 py-6 sm:px-6 space-y-6">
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
          <p className="mt-1">Photographs: <a className="underline" href="https://www.pexels.com/photo/a-receptionist-and-a-practitioner-at-the-reception-4269274/">Cedric Fauntleroy</a>,{' '}
            <a className="underline" href="https://www.pexels.com/photo/woman-wearing-a-white-lab-coat-looking-through-a-microscope-8770727/">Gustavo Fring</a>,{' '}
            <a className="underline" href="https://www.pexels.com/photo/healthy-person-woman-hand-6823504/">Artem Podrez</a> (Pexels).</p>
        </footer>
      </main>
      <div className="toast-stack" role="status" aria-live="polite">
        {toasts.map(t => <div key={t.id} className="toast-item">
          <span>{t.text}</span>
          <button type="button" aria-label="Dismiss message"
            onClick={() => setToasts(x => x.filter(y => y.id !== t.id))}>×</button>
        </div>)}
      </div>
    </div>);
}

function Login({ onPick, say, toast }: { onPick: (r: Role) => void; say: (m: string) => void; toast: string }) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [name, setName] = useState('');
  const [signupRole, setSignupRole] = useState<SignupRole>('patient');
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [formError, setFormError] = useState('');
  const [journeyOpen, setJourneyOpen] = useState(false);
  const [journeyQr, setJourneyQr] = useState('');
  useEffect(() => {
    QRCode.toDataURL(`${location.origin}/share/sample`, { width: 240 })
      .then(setJourneyQr).catch(() => setJourneyQr(''));
  }, []);
  const realLogin = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setFormError('');
    if (!email.trim() || !password) { setFormError('Enter your email and password.'); return; }
    setBusy(true);
    try { const { error } = await signIn(email.trim(), password); if (error) throw error; say('Signed in, loading your record…'); }
    catch (e) { setFormError(readable(e instanceof Error ? e.message : 'Login failed')); }
    finally { setBusy(false); }
  };
  const realSignup = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setNotice(''); setFormError('');
    if (name.trim().length < 2) { setFormError('Enter your full name so your record is labelled correctly.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setFormError('Enter a valid email address, for example sara@example.com.'); return; }
    if (password.length < 8) { setFormError('Choose a password of at least 8 characters.'); return; }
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
    } catch (e) { setFormError(readable(e instanceof Error ? e.message : 'Sign up failed')); }
    finally { setBusy(false); }
  };
  const errProps = formError
    ? { 'aria-describedby': 'login-form-error', 'aria-invalid': true as const } : {};
  const journey = [
    { n: 1, diagram: <SignDiagram />,
      title: 'Doctor signs the visit',
      line: 'With consent, AI drafts the note and prescription. The doctor edits and signs.' },
    { n: 2, diagram: <LabDiagram />,
      title: 'Lab delivers the result',
      line: 'The signed request reaches the lab live. Results show the lab and upload time.' },
    { n: 3, diagram: <RecordDiagram />,
      title: 'It lands in your record',
      line: 'Visits, prescriptions and results in one timeline you own, with trends.' },
    { n: 4, diagram: <ShareDiagram qr={journeyQr} />,
      title: 'You share by QR',
      line: 'Share by QR with an expiry you choose. Every view is logged.' },
  ];
  return (<div className="login-shell grid lg:grid-cols-2">
    <OfflineBanner />
    <section className="journey-panel on-navy order-2 lg:order-1" aria-label="How MedLink works">
      <div className="journey-head">
        <Logo size={34} />
        <div>
          <h2>One connected history, from visit to lab result.</h2>
          <p>For patients, doctors and labs. Free for patients.
            Doctor and lab accounts are approved by an admin first.</p>
        </div>
      </div>
      <button type="button" className="journey-toggle btn-ghost lg:hidden"
        aria-expanded={journeyOpen} aria-controls="journey-more"
        onClick={() => setJourneyOpen(o => !o)}>
        {journeyOpen ? 'Hide how it works' : 'How it works'}</button>
      <div id="journey-more" className={journeyOpen ? 'journey-more open' : 'journey-more'}>
      <ol className="journey-steps">
        {journey.map(step => <li key={step.n} className="journey-step">
          <span className="journey-num" aria-hidden="true">{step.n}</span>
          {step.diagram}
          <div className="journey-copy">
            <h3>{step.title}</h3>
            <p>{step.line}</p>
          </div>
        </li>)}
      </ol>
      <p className="journey-consent">
        <span aria-hidden="true">↩</span> Consent flows back: you grant or revoke doctor
        access, and consent is asked again before every visit.
      </p>
      <p className="journey-close">
        Nothing is sent unsigned. The patient owns the record and controls sharing.
      </p>
      <p className="journey-credits">Sample data only.</p>
      </div>
    </section>
    <div className="login-form-wrap order-1 lg:order-2 grid place-items-center px-5 py-6">
      <div className="login-card w-full max-w-md space-y-4">
        <div>
          <h1 className="login-title text-2xl font-bold" style={{ letterSpacing: '-.015em' }}>
            {mode === 'signin' ? 'Sign in' : 'Create your account'}</h1>
          <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>
            {mode === 'signin'
              ? 'Doctor, lab, patient and admin each sign in to their own account. Sample data only.'
              : 'Patients can start at once. Doctor and lab accounts are approved by an admin first. Sample data only.'}</p>
        </div>
        {notice && <p className="text-sm rounded-xl border px-4 py-3" role="status"
          style={{ borderColor: 'var(--line)', background: 'var(--mist-2)' }}>{notice}</p>}
        {formError && <p id="login-form-error" className="form-error" role="alert">{formError}</p>}
        {mode === 'signin' ? <>
        <form className="space-y-3" onSubmit={realLogin}>
          <label className="block text-sm font-medium">Email
            <input className="input mt-1" {...errProps} type="email" autoComplete="username" placeholder="doctor@example.com"
              value={email} onChange={e => setEmail(e.target.value)} /></label>
          <label className="block text-sm font-medium">Password
            <input className="input mt-1" {...errProps} type="password" autoComplete="current-password" placeholder="Password"
              value={password} onChange={e => setPassword(e.target.value)} /></label>
          <button className="btn w-full" type="submit" aria-busy={busy} disabled={!supabaseConfigured || busy}>
            {!supabaseConfigured ? 'Live login is not configured' : busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
        <button type="button" className="btn-ghost w-full"
          onClick={() => { setMode('signup'); setNotice(''); setFormError(''); }}>
          New to MedLink? Sign up</button>
        </> : <>
        <form className="space-y-3" onSubmit={realSignup}>
          <label className="block text-sm font-medium">
            {signupRole === 'lab' ? 'Lab name' : 'Full name'}
            <input className="input mt-1" {...errProps} type="text" autoComplete="name"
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
            <input className="input mt-1" {...errProps} type="email" autoComplete="email" placeholder="sara@example.com"
              value={email} onChange={e => setEmail(e.target.value)} /></label>
          <label className="block text-sm font-medium">Password
            <input className="input mt-1" {...errProps} type="password" autoComplete="new-password"
              placeholder="At least 8 characters" aria-describedby="password-help"
              value={password} onChange={e => setPassword(e.target.value)} />
            <span id="password-help" className="block text-xs mt-1" style={{ color: 'var(--muted)' }}>
              At least 8 characters. You will use it to sign in.</span></label>
          <button className="btn w-full" type="submit" aria-busy={busy} disabled={busy}>
            {busy ? 'Creating account…' : 'Sign up'}</button>
        </form>
        <button type="button" className="btn-ghost w-full"
          onClick={() => { setMode('signin'); setNotice(''); setFormError(''); }}>
          Already have an account? Sign in</button>
        </>}
        {toast && <p className="text-sm font-medium" role="status">{toast}</p>}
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
/** Small inline SVG section icons (no icon dependency, no emoji). Decorative:
    the text label carries the meaning, so icons are aria-hidden. */
const SECTION_ICONS: Record<string, string> = {
  patients: 'M8 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-5 9c.8-3 2.8-4.5 5-4.5S12.2 17 13 20',
  record: 'M5 3h14v18H5z M9 8h6M9 12h6M9 16h4',
  results: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  visit: 'M12 5v14M5 12h14',
  inbox: 'M3 13h5l2 3h4l2-3h5M5 5h14v14H5z',
  pending: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm0-13v5l3 2',
  delivered: 'M4 12.5 9.5 18 20 6.5',
  prescriptions: 'M7 3h10v18H7z M10 8h4M10 12h4',
  doctors: 'M12 21s-7-4.6-9.5-9A5.5 5.5 0 0 1 12 6a5.5 5.5 0 0 1 9.5 6C19 16.4 12 21 12 21Z',
  emergency: 'M12 3v18M3 12h18',
  sharing: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h3v3h-3zM18 18h2v2h-2z',
  overview: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  approvals: 'M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6zM9 12l2 2 4-4',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM3 20c.7-3 3-4.5 6-4.5s5.3 1.5 6 4.5M16 5a3.5 3.5 0 0 1 0 7M18 15.7c1.6.7 2.6 2 3 4.3',
  places: 'M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M2 21h20M9 7h2m-2 4h2m-2 4h2',
  corrections: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z',
  activity: 'M3 12h4l2.5-6 4 12L16 12h5',
};
function SectionIcon({ id }: { id: string }) {
  const d = SECTION_ICONS[id];
  if (!d) return null;
  return <svg className="section-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d={d} fill="none" stroke="currentColor" strokeWidth="1.8"
      strokeLinecap="round" strokeLinejoin="round" /></svg>;
}
/** Section tabs: bottom nav on mobile (max 5, rest under More), rail on md+. */
function SectionLayout({ label, sections, active, onSelect, context, children }: {
  label: string; sections: SectionDef[]; active: string;
  onSelect: (id: string) => void; context?: React.ReactNode; children: React.ReactNode;
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const overflow = sections.length > 5;
  const primary = overflow ? sections.slice(0, 4) : sections;
  const rest = overflow ? sections.slice(4) : [];
  const activeInRest = rest.some(sec => sec.id === active);
  const item = (sec: SectionDef) => {
    const selected = sec.id === active;
    return <button key={sec.id} type="button"
      onClick={() => { onSelect(sec.id); setMoreOpen(false); }}
      aria-current={selected ? 'page' : undefined}>
      <SectionIcon id={sec.id} />
      <span>{sec.label}</span>
      {sec.badge !== undefined && <span className="badge">{sec.badge}</span>}
    </button>;
  };
  return <div className="flex flex-col md:flex-row gap-5 items-start">
    <nav aria-label={label} className="section-nav on-navy w-full md:w-56 shrink-0 md:sticky md:top-24">
      <span className="nav-group-label">{label}</span>
      <span className="nav-desktop">{sections.map(item)}</span>
      <span className="nav-mobile">{primary.map(item)}
        {overflow && <button type="button" aria-expanded={moreOpen}
          aria-current={activeInRest ? 'page' : undefined}
          onClick={() => setMoreOpen(o => !o)}>
          <SectionIcon id="activity" /><span>More</span></button>}
      </span>
      {overflow && moreOpen && <span className="nav-more" role="group" aria-label="More sections">
        {rest.map(item)}</span>}
    </nav>
    <div key={active} className="section-enter flex-1 min-w-0 w-full space-y-5">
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
function ResultCard({ result, patientName, previous }: {
  result: LabResultRow; patientName?: string; previous?: LabResultRow;
}) {
  const delta = deltaLabel(result.value, previous?.value, result.unit ?? '');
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
    {result.reference_range && <p className="text-sm">Reference: {result.reference_range}{' '}
      <FlagChip value={result.value} reference={result.reference_range} /></p>}
    {delta && <p className="text-sm">{delta}</p>}
    {result.report_path && <p className="text-xs text-baby">Report: {result.report_path}</p>}
    <p><IssuedBy lab={result.labs?.name} at={result.issued_at} /></p>
    <p className="text-xs text-baby">sample data, in patient record</p>
  </div>;
}

/** Previous result of the same test for the same patient, from loaded rows. */
function previousOf(all: LabResultRow[], r: LabResultRow): LabResultRow | undefined {
  return all
    .filter(x => x.patient_id === r.patient_id && x.id !== r.id
      && (x.lab_requests?.test_name ?? '') === (r.lab_requests?.test_name ?? '')
      && +new Date(x.issued_at) < +new Date(r.issued_at))
    .sort((a, b) => +new Date(b.issued_at) - +new Date(a.issued_at))[0];
}
function WorkspaceTools({ scope, searchItems, notices }: {
  scope: string; searchItems: SearchItem[]; notices: Notice[];
}) {
  return <div className="flex flex-wrap gap-2 justify-end">
    <SearchPalette items={searchItems} scope={scope} />
    <Notifications scope={scope} items={notices} />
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
      const visit = signVisit({ ...s.visit, consent: true }, 'doctor-demo'); // record consent exists; recording consent is per visit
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
            <p><IssuedBy lab="Sample Lab" at={s.result.issuedAt} /></p>
            <p className="text-sm">Reference: below 5.7%{' '}
              <FlagChip value={s.result.value} reference="below 5.7%" /></p>
            <p className="text-xs text-baby">sample data, in patient record</p></div>
        : <p className="text-sm text-sky2-200">No results yet. Delivered lab results for your patients appear here in one place.</p>}
      </div></div>}
    {section === 'visit' && <div className="card space-y-3"><h3 className="font-semibold">New visit: Sara Sample</h3>
      <div className="rounded-xl px-4 py-3 border border-sky2-400/25 space-y-1">
        <p className="text-sm"><b>Allergies:</b> Penicillin (sample data)</p>
        <p className="text-sm"><b>Current medications:</b> Metformin 1000 mg twice daily (sample data)</p>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Consent for this visit</legend>
        <p className="text-sm text-sky2-200">Ask before every visit. The answer is recorded in the
          patient access log. If refused, write the visit manually, no recording.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={s.consent}
            className={s.consent ? 'btn text-sm' : 'btn-ghost text-sm'}
            onClick={() => {
              setS(p => ({ ...p, consent: true,
                accessLog: [...p.accessLog, `Visit consent granted, ${new Date().toLocaleTimeString()}`] }));
              say('Consent granted for this visit, recorded in the access log (demo).');
            }}>Patient consents to recording</button>
          <button type="button" className="btn-ghost text-sm"
            onClick={() => {
              setS(p => ({ ...p, consent: false, transcript: 'Manual entry',
                note: p.note || 'Manual visit note. ', meds: p.meds.length ? p.meds : READY_DRAFT.medicines,
                accessLog: [...p.accessLog, `Visit consent refused, manual entry, ${new Date().toLocaleTimeString()}`] }));
              say('Recording refused, recorded in the access log. Write the visit manually below (demo).');
            }}>Patient refused, write manually</button>
        </div>
      </fieldset>
      {s.consent && (!recording
        ? <button className="btn" onClick={startRec}>● Record visit</button>
        : <div className="flex items-center gap-3"><span className="text-red-400 animate-pulse">●</span>
            <span>{String(Math.floor(secs / 60)).padStart(2, '0')}:{String(secs % 60).padStart(2, '0')}</span>
            <span className="flex gap-1 items-end h-6">{[0, 1, 2, 3, 4, 5].map(i =>
              <span key={i} className="wave-bar w-1.5 bg-sky2-400 rounded" style={{ height: 18, animationDelay: `${i * 0.12}s` }} />)}</span>
            <button className="btn" onClick={stopRec}>Stop &amp; transcribe</button></div>)}
      {s.transcript && <>{s.transcript === 'Manual entry'
        ? <p className="text-sm"><b>Manual entry.</b> No recording was made for this visit.</p>
        : <p className="text-sm"><b>Transcript:</b> {s.transcript}</p>}
        <label className="block text-sm">AI draft note (edit before signing)
          <textarea className="input mt-1" rows={3} value={s.note} onChange={e => setS(p => ({ ...p, note: e.target.value }))} /></label>
        <div><b className="text-sm">Prescription draft</b>
          {s.meds.map((m, i) => <p key={i} className="text-sm">{m.name} {m.dose}, {m.frequency}
            <button className="ml-2 text-sky2-300" onClick={() => setS(p => ({ ...p, meds: p.meds.filter((_, j) => j !== i) }))}>remove</button></p>)}
          <div className="flex flex-wrap gap-2 mt-2">
            <input className="input" aria-label="New medicine name" placeholder="Medicine" value={newMed.name} onChange={e => setNewMed({ ...newMed, name: e.target.value })} />
            <input className="input" aria-label="New medicine dose" placeholder="Dose" value={newMed.dose} onChange={e => setNewMed({ ...newMed, dose: e.target.value })} />
            <input className="input" aria-label="New medicine frequency" placeholder="Frequency" value={newMed.frequency} onChange={e => setNewMed({ ...newMed, frequency: e.target.value })} />
            <button className="btn-ghost" onClick={() => newMed.name && setS(p => ({ ...p, meds: [...p.meds, newMed] }))}>Add medicine</button></div></div>
        <div>
          <span className="text-sm font-medium">Lab request, quick pick</span>
          <div className="chip-row mt-1">
            {LAB_CATALOG.map(c => <button key={c.test} type="button"
              className={s.labTest === c.test ? 'btn text-sm' : 'btn-ghost text-sm'}
              aria-pressed={s.labTest === c.test}
              onClick={() => setS(p => ({ ...p, labTest: c.test }))}>{c.test}</button>)}
          </div>
          <label className="block text-sm mt-2">Or type a test
            <input className="input mt-1" value={s.labTest} onChange={e => setS(p => ({ ...p, labTest: e.target.value }))} /></label>
        </div>
        {s.result && s.labTest.trim().toLowerCase() === 'hba1c' &&
          <p className="text-sm rounded-xl px-3 py-2 border" role="alert"
            style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}>
            Possible duplicate test: HbA1c was already delivered for Sara Sample on{' '}
            {when(s.result.issuedAt)} with value {s.result.value}% (Sample Lab).
            Ordering again may repeat a test. You can still proceed if it is needed.</p>}
        <SignaturePad />
        <button className="btn" onClick={sign} disabled={s.visit.status === 'signed'}>
          {s.visit.status === 'signed' ? `Signed ${s.visit.signedAt?.slice(11, 16)}, sent to lab` : 'Sign & send'}</button>
        {!canSendToLab(s.visit) && <p className="text-xs text-baby">Unsigned drafts are never sent.</p>}
        {s.visit.status === 'signed' &&
          <button type="button" className="btn-ghost text-sm ml-2" onClick={printSheet}>
            Print prescription</button>}</>}
    </div>}
    <PrescriptionSheet clinic="Sample Clinic" doctor="Dr Sample" patient="Sara Sample"
      date={new Date().toLocaleDateString()} meds={s.meds}
      allergies="Penicillin (sample data)"
      currentMeds="Metformin 1000 mg twice daily (sample data)" />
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
            <p className="text-sm text-sky2-200">Unit % and reference below 5.7% prefilled for HbA1c.{' '}
              <FlagChip value={value} reference="below 5.7%" /></p>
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
            <p><IssuedBy lab="Sample Lab" at={s.result.issuedAt} /></p>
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
  const t = PATIENT_STRINGS.en;
  const [demoAllergies, setDemoAllergies] = useState('Penicillin (sample data)');
  const [demoMeds, setDemoMeds] = useState('Metformin 1000 mg twice daily (sample data)');
  const [demoCorrection, setDemoCorrection] = useState('');
  const [demoCorrections, setDemoCorrections] = useState<string[]>([]);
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
      { id: 'emergency', label: 'Emergency Card' },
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
            <p><IssuedBy lab="Sample Lab" at={s.result.issuedAt} /></p>
            <p className="text-sm">Reference: below 5.7%{' '}
              <FlagChip value={s.result.value} reference="below 5.7%" /></p>
            <p className="text-xs text-baby">sample data</p></div>
        : <p className="text-sm text-sky2-200">No results yet. Lab results delivered to your record appear here.</p>}
      </div></div>}
    {section === 'prescriptions' && <div className="card space-y-3"><h3 className="font-semibold">{t.myPrescriptions}</h3>
      {s.visit.status === 'signed' && s.meds.length
        ? <div className="rounded-xl px-4 py-3 border border-sky2-400/25 bg-navy-900/40 space-y-1">
            {s.meds.map((m, i) => <p key={i} className="text-sm"><b>{m.name}</b> {m.dose}, {m.frequency}</p>)}
            <p className="text-xs text-baby">Signed by the doctor, sample data</p></div>
        : <p className="text-sm text-sky2-200">No signed prescriptions yet.</p>}
    </div>}
    {section === 'doctors' && <div className="card space-y-3"><h3 className="font-semibold">{t.doctorsConsent}</h3>
      <div className="rounded-xl px-4 py-3 border border-sky2-400/25 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <b>Dr Sample</b>
          <span className={s.consent ? 'flag-chip is-inside' : 'status-chip'}>
            {s.consent ? '✓ Active consent' : 'No consent'}</span>
        </div>
        <span className="block text-xs text-baby">Sample Clinic, sample data</span>
        <button type="button" className={s.consent ? 'btn-ghost text-sm' : 'btn text-sm'}
          onClick={() => {
            setS(p => ({ ...p, consent: !p.consent }));
            say(s.consent ? 'Consent revoked for Dr Sample (demo).' : 'Consent granted to Dr Sample (demo).');
          }}>{s.consent ? 'Revoke consent' : 'Grant consent'}</button>
      </div>
      <p className="text-sm text-sky2-200">Only doctors with your active consent can see your record.</p>
    </div>}
    {section === 'record' && <div className="grid gap-5 lg:grid-cols-2 items-start">
      <div className="card space-y-3">
        <h3 className="font-semibold">Allergies and current medications</h3>
        <label className="block text-sm">Allergies
          <input className="input mt-1" value={demoAllergies} onChange={e => setDemoAllergies(e.target.value)} /></label>
        <label className="block text-sm">Current medications
          <input className="input mt-1" value={demoMeds} onChange={e => setDemoMeds(e.target.value)} /></label>
        <button type="button" className="btn text-sm"
          onClick={() => say('Health details saved (demo). They print on prescriptions.')}>
          Save health details</button>
        <p className="text-sm"><b>Medication reminders:</b>{' '}
          {s.meds.length ? s.meds.map(m => `${m.name} ${m.dose}, ${m.frequency}`).join('; ')
            : 'From your latest signed prescription, display only.'}</p>
      </div>
      <div className="card space-y-3">
        <h3 className="font-semibold">There is an error in my data</h3>
        <label className="block text-sm">What should it say?
          <textarea className="input mt-1" rows={3} value={demoCorrection}
            onChange={e => setDemoCorrection(e.target.value)} /></label>
        <button type="button" className="btn text-sm" onClick={() => {
          if (demoCorrection.trim().length < 5) { say('Describe the error first.'); return; }
          setDemoCorrections([demoCorrection.trim(), ...demoCorrections]);
          setDemoCorrection('');
          say('Correction request sent (demo). The admin sees it in the correction log.');
        }}>There is an error in my data</button>
        {demoCorrections.map((c, i) => <p key={i} className="text-sm">{c}
          <span className="block text-xs text-baby">open, demo</span></p>)}
      </div>
    </div>}
    {section === 'emergency' && <div className="card space-y-3">
      <h3 className="font-semibold">Emergency Card: Sara Sample</h3>
      <p className="text-sm"><b>Allergies:</b> {demoAllergies || 'None recorded'}</p>
      <p className="text-sm"><b>Current medications:</b> {demoMeds || 'None recorded'}</p>
      <p className="text-sm"><b>Doctor:</b> Dr Sample, Sample Clinic</p>
      <button type="button" className="btn text-sm" onClick={() => setSection('sharing')}>
        Create QR share</button>
      <p className="text-xs text-baby">sample data. Show this card with your QR share in an emergency.</p>
    </div>}
    {section === 'sharing' && <div className="space-y-5">
      <StatStrip stats={[
        { label: 'Active shares', value: s.share ? 1 : 0, note: 'sample data' },
        { label: 'Views logged', value: s.accessLog.length },
        { label: 'Doctors with consent', value: 1 },
      ]} />
      <div className="card space-y-3"><h3 className="font-semibold">{t.shareTitle}</h3>
      <div className="flex gap-2">{[1, 24, 168].map(h =>
        <button key={h} className={hours === h ? 'btn' : 'btn-ghost'} onClick={() => setHours(h)}>{h === 168 ? '7 days' : `${h}h`}</button>)}</div>
      <button className="btn" onClick={makeShare}>Create QR share</button>
      {qr && s.share && <div className="space-y-2"><img src={qr} alt="Share QR code" width={176} height={176} className="rounded-xl w-44 h-44" />
        <p className="text-sm break-all">{location.origin}/share/{s.share.token}</p>
        <p className="text-xs text-baby">Expires {new Date(s.share.expiresAt).toLocaleString()}</p>
        <button className="btn-ghost" onClick={() => setS(p => ({ ...p, accessLog: [...p.accessLog, `Viewed via share, ${new Date().toLocaleTimeString()}`] }))}>
          Simulate a view (demo)</button></div>}
      <div><b className="text-sm">{t.accessLog}</b>
        {s.accessLog.length
          ? s.accessLog.map((a, i) => <p key={i} className="text-sm">{a}</p>)
          : <p className="text-sm text-sky2-200">No accesses logged yet.</p>}</div>
      </div></div>}
    </SectionLayout>
    <PrescriptionSheet clinic="Sample Clinic" doctor="Dr Sample" patient="Sara Sample"
      date={new Date().toLocaleDateString()} meds={s.meds}
      allergies={demoAllergies} currentMeds={demoMeds} />
  </>);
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
  const [visitConsent, setVisitConsent] = useState<'undecided' | 'granted' | 'refused'>('undecided');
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
  const draftKey = (patientId: string) => `medlink-draft-${profile.id}-${patientId}`;
  const pick = (p: PatientRow) => {
    setSel(p); setDone(false); setVisitConsent('undecided');
    // Restore an autosaved unsigned draft for this patient, if one exists.
    try {
      const saved = JSON.parse(localStorage.getItem(draftKey(p.id)) ?? 'null') as
        { transcript: string; note: string; meds: Med[]; labTest: string } | null;
      if (saved?.transcript) {
        setTranscript(saved.transcript); setNote(saved.note);
        setMeds(saved.meds); setLabTest(saved.labTest);
        say(`Restored your autosaved draft for ${p.full_name}. It is not signed or sent.`);
        return;
      }
    } catch { /* storage unavailable */ }
    setTranscript(''); setNote(''); setMeds([]); setLabTest('HbA1c');
  };
  useEffect(() => {
    if (!patient || !transcript || done) return;
    try {
      localStorage.setItem(draftKey(patient.id),
        JSON.stringify({ transcript, note, meds, labTest }));
    } catch { /* storage unavailable */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patient?.id, transcript, note, meds, labTest, done]);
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
    if (visitConsent === 'undecided') { say('Ask the patient for consent for this visit first, granted or refused.'); return; }
    if (!note.trim()) { say('The visit note is empty. Edit the draft before signing.'); return; }
    if (!labTest.trim()) { say('Enter the lab test to request, or it cannot be sent to the lab.'); return; }
    setBusy(true);
    try {
      const doctorRowId = await myDoctorRowId(profile.id);
      await signAndSendVisit({ doctorRowId, patientId: patient.id,
        transcript: visitConsent === 'refused' ? 'Manual entry. Patient refused recording for this visit.' : transcript,
        note: note.trim(), meds, labTest: labTest.trim() });
      setDone(true); results.reload(); overview.reload();
      try { localStorage.removeItem(draftKey(patient.id)); } catch { /* ignore */ }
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
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-2xl font-bold">Doctor dashboard</h2>
      <WorkspaceTools scope="doctor workspace"
        searchItems={[
          ...(patients.data ?? []).map(p => ({
            id: `patient-${p.id}`, label: p.full_name, hint: 'Patient, open record',
            run: () => { pick(p); setSection('record'); },
          })),
          ...(results.data ?? []).map(r => ({
            id: `result-${r.id}`,
            label: `${r.lab_requests?.test_name ?? 'Result'} ${r.value}${r.unit ?? ''}`,
            hint: `Result, ${r.patients?.full_name ?? 'patient'}`,
            run: () => { setResultPatient(r.patient_id); setSection('results'); },
          })),
        ]}
        notices={(results.data ?? []).slice(0, 8).map(r => ({
          id: `delivered-${r.id}`,
          text: `${r.lab_requests?.test_name ?? 'Result'} ${r.value}${r.unit ?? ''} delivered for ${r.patients?.full_name ?? 'a patient'}`,
          at: r.issued_at,
          run: () => { setResultPatient(r.patient_id); setSection('results'); },
        }))} />
    </div>
    <SectionLayout label="Doctor sections" active={section} onSelect={setSection}
      context={<>Doctor workspace{patient
        ? <>, selected patient <b>{patient.full_name}</b></> : ''}, sample data</>} sections={[
      { id: 'patients', label: 'My Patients', badge: patients.data?.length ?? 0 },
      { id: 'record', label: 'Patient Record' },
      { id: 'results', label: 'Results', badge: results.data?.length ?? 0 },
      { id: 'inbox', label: 'New Results Inbox', badge: (results.data ?? [])
          .filter(r => Date.now() - +new Date(r.issued_at) < 7 * 86400_000).length },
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
        : <Skeleton label="Loading my patients" />)}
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
        {g.rows.map(r => <ResultCard key={r.id} result={r} patientName={g.name} previous={previousOf(results.data ?? [], r)} />)}
      </div>)}
      </div></div>}
    {section === 'inbox' && <div className="card space-y-3">
      <h3 className="font-semibold">New results inbox</h3>
      <p className="text-sm text-sky2-200">Results delivered in the last 7 days for your consented patients.</p>
      {(results.data ?? []).filter(r => Date.now() - +new Date(r.issued_at) < 7 * 86400_000).length === 0 &&
        <p className="text-sm text-sky2-200">No new results this week. Delivered results land here and in Results.</p>}
      {(results.data ?? [])
        .filter(r => Date.now() - +new Date(r.issued_at) < 7 * 86400_000)
        .map(r => <ResultCard key={r.id} result={r} previous={previousOf(results.data ?? [], r)} />)}
    </div>}
    {section === 'visit' && (patient ? <div className="card space-y-3"><h3 className="font-semibold">New visit: {patient.full_name}</h3>
      <div className="rounded-xl px-4 py-3 border border-sky2-400/25 space-y-1">
        <p className="text-sm"><b>Allergies:</b> {patient.allergies?.trim() || 'None recorded, ask the patient'}</p>
        <p className="text-sm"><b>Current medications:</b> {patient.current_medications?.trim() || 'None recorded'}</p>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Consent for this visit</legend>
        <p className="text-sm text-sky2-200">Ask before every visit. The answer is recorded in the
          patient access log. If refused, write the visit manually, no recording.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={visitConsent === 'granted'}
            className={visitConsent === 'granted' ? 'btn text-sm' : 'btn-ghost text-sm'}
            onClick={async () => {
              setVisitConsent('granted');
              try { await logVisitConsent(patient.id, profile.display_name, true); say('Consent granted for this visit, recorded in the access log.'); }
              catch { say('Consent granted. Access log entry needs migration 0010, not recorded yet.'); }
            }}>Patient consents to recording</button>
          <button type="button" aria-pressed={visitConsent === 'refused'}
            className={visitConsent === 'refused' ? 'btn text-sm' : 'btn-ghost text-sm'}
            onClick={async () => {
              setVisitConsent('refused');
              setTranscript('Manual entry');
              try { await logVisitConsent(patient.id, profile.display_name, false); say('Recording refused, recorded in the access log. Write the visit manually below.'); }
              catch { say('Recording refused. Access log entry needs migration 0010. Write the visit manually below.'); }
            }}>Patient refused, write manually</button>
        </div>
      </fieldset>
      {visitConsent === 'granted' && (!recording
        ? <button className="btn" disabled={done} onClick={startRec}>● Record visit</button>
        : <div className="flex items-center gap-3"><span className="text-red-400 animate-pulse">●</span>
            <span>{String(Math.floor(secs / 60)).padStart(2, '0')}:{String(secs % 60).padStart(2, '0')}</span>
            <span className="flex gap-1 items-end h-6">{[0, 1, 2, 3, 4, 5].map(i =>
              <span key={i} className="wave-bar w-1.5 bg-sky2-400 rounded" style={{ height: 18, animationDelay: `${i * 0.12}s` }} />)}</span>
            <button className="btn" onClick={stopRec}>Stop &amp; transcribe</button></div>)}
      {transcript && <>{visitConsent === 'refused'
        ? <p className="text-sm"><b>Manual entry.</b> No recording was made for this visit.</p>
        : <p className="text-sm"><b>Transcript:</b> {transcript}</p>}
        <label className="block text-sm">AI draft note (edit before signing)
          <textarea className="input mt-1" rows={3} value={note} onChange={e => setNote(e.target.value)} /></label>
        <p className="text-xs text-baby">{note.trim().length} characters
          {note.trim().length < 20 ? ', a signed note should say what was found and what happens next.' : ', ready to review and sign.'}</p>
        <div><b className="text-sm">Prescription draft</b>
          {meds.map((m, i) => <div key={i} className="flex flex-wrap gap-2 mt-2">
            <input className="input" aria-label={`Medicine ${i + 1} name`} value={m.name}
              onChange={e => setMeds(meds.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} />
            <input className="input" aria-label={`Medicine ${i + 1} dose`} value={m.dose}
              onChange={e => setMeds(meds.map((x, j) => j === i ? { ...x, dose: e.target.value } : x))} />
            <input className="input" aria-label={`Medicine ${i + 1} frequency`} value={m.frequency}
              onChange={e => setMeds(meds.map((x, j) => j === i ? { ...x, frequency: e.target.value } : x))} />
            <button type="button" className="btn-ghost text-sm"
              onClick={() => setMeds(meds.filter((_, j) => j !== i))}>Remove</button>
          </div>)}
          <p className="text-xs mt-1 text-baby">Draft autosaves on this device until you sign.
            Check every medicine name and dose before signing.</p>
          <div className="flex flex-wrap gap-2 mt-2">
            <input className="input" aria-label="New medicine name" placeholder="Medicine" value={newMed.name} onChange={e => setNewMed({ ...newMed, name: e.target.value })} />
            <input className="input" aria-label="New medicine dose" placeholder="Dose" value={newMed.dose} onChange={e => setNewMed({ ...newMed, dose: e.target.value })} />
            <input className="input" aria-label="New medicine frequency" placeholder="Frequency" value={newMed.frequency} onChange={e => setNewMed({ ...newMed, frequency: e.target.value })} />
            <button className="btn-ghost" onClick={() => newMed.name && setMeds([...meds, newMed])}>Add medicine</button></div></div>
        <div>
          <span className="text-sm font-medium">Lab request, quick pick</span>
          <div className="chip-row mt-1">
            {LAB_CATALOG.map(c => <button key={c.test} type="button"
              className={labTest === c.test ? 'btn text-sm' : 'btn-ghost text-sm'}
              aria-pressed={labTest === c.test}
              onClick={() => setLabTest(c.test)}>{c.test}</button>)}
          </div>
          <label className="block text-sm mt-2">Or type a test
            <input className="input mt-1" value={labTest} onChange={e => setLabTest(e.target.value)} /></label>
          {!labTest.trim() && <p className="text-xs mt-1" style={{ color: 'var(--danger)' }}>
            A lab test is required before signing, so the lab receives a clear request.</p>}
        </div>
        {(() => {
          const last = (results.data ?? [])
            .filter(r => r.patient_id === patient.id
              && (r.lab_requests?.test_name ?? '').toLowerCase() === labTest.trim().toLowerCase())
            .sort((a, b) => +new Date(b.issued_at) - +new Date(a.issued_at))[0];
          const recent = last && Date.now() - +new Date(last.issued_at) < 90 * 86400_000;
          return recent ? <p className="text-sm rounded-xl px-3 py-2 border" role="alert"
            style={{ borderColor: 'var(--danger)', color: 'var(--danger)' }}>
            Possible duplicate test: {labTest} was already delivered for {patient.full_name} on{' '}
            {when(last.issued_at)} with value {last.value}{last.unit ?? ''} ({last.labs?.name ?? 'lab'}).
            Ordering again may repeat a test. You can still proceed if it is needed.</p> : null;
        })()}
        <SignaturePad />
        <button className="btn" onClick={sign} disabled={busy || done}>
          {done ? 'Signed, sent to lab' : busy ? 'Signing…' : 'Sign & send'}</button>
        {!done && <p className="text-xs text-baby">Unsigned drafts are never sent.</p>}
        {done && <div className="rounded-xl px-3 py-2 bg-navy-700 ring-1 ring-emerald-300/50 space-y-2" role="status">
          <p className="text-sm">✓ Signed and sent to the lab for {patient.full_name}. The signed visit is in the
            Patient Record section; the lab result will appear there and in Results when delivered.</p>
          <button type="button" className="btn-ghost text-sm" onClick={() => {
            setDone(false); setVisitConsent('undecided'); setTranscript(''); setNote(''); setMeds([]); setLabTest('HbA1c');
          }}>Start another visit</button>
          <button type="button" className="btn-ghost text-sm ml-2"
            onClick={() => setSection('record')}>View patient record</button>
          <button type="button" className="btn-ghost text-sm ml-2" onClick={printSheet}>
            Print prescription</button>
        </div>}</>}
    </div> : noPatient)}
    </SectionLayout>
    {patient && <PrescriptionSheet clinic="Sample Clinic" doctor={profile.display_name}
      patient={patient.full_name} date={new Date().toLocaleDateString()}
      meds={meds} allergies={patient.allergies} currentMeds={patient.current_medications} />}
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
  const [unit, setUnit] = useState('%');
  const [reference, setReference] = useState('below 5.7%');
  const [queueSearch, setQueueSearch] = useState('');
  const [queueSort, setQueueSort] = useState<'oldest' | 'newest'>('oldest');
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
  useEffect(() => {
    const c = sel ? catalogFor(sel.test_name) : undefined;
    setUnit(c?.unit ?? '');
    setReference(c?.reference ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel?.id]);
  const refreshAll = () => { reqs.reload(); delivered.reload(); };
  const deliver = async () => {
    if (!sel || !profile.lab_id) { say('This lab account has no lab assigned in its profile.'); return; }
    if (!value.trim() || Number.isNaN(Number(value))) { say('Enter the result as a number, for example 8.1.'); return; }
    const patientName = sel.patients?.full_name ?? 'the patient';
    setBusy(true);
    try {
      const { statusUpdated, result } = await deliverResult({
        request: sel, labId: profile.lab_id, value: value.trim(), unit: unit.trim(),
        referenceRange: reference.trim(), reportPath: file || null,
      });
      setConfirmation({
        patientName, test: sel.test_name,
        value: result.value, unit: result.unit ?? unit.trim(), at: result.issued_at,
      });
      setSelId(sel.id); setSection('delivered');
      say(statusUpdated
        ? `Delivered ${sel.test_name} ${result.value}${result.unit ?? unit.trim()} to ${patientName}, now visible in the patient record.`
        : `Delivered ${sel.test_name} ${result.value}${result.unit ?? unit.trim()} to ${patientName}, visible in the patient record. Request status could not flip yet (needs migration 0005).`);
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
      {r.status !== 'delivered' && <> <span className="queue-age">{ageLabel(r.created_at)}</span>
        {Date.now() - +new Date(r.created_at) > 24 * 3600_000 &&
          <> <span className="sla-chip">Over 24h, deliver soon</span></>}</>}
    </button>);
  return (<>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-2xl font-bold">Lab</h2>
      <div className="flex flex-wrap gap-2">
        <WorkspaceTools scope="lab workspace"
          searchItems={(reqs.data ?? []).map(r => ({
            id: `req-${r.id}`, label: `${r.test_name}, ${r.patients?.full_name ?? 'patient'}`,
            hint: `Request, ${r.status}`,
            run: () => { setSelId(r.id); setSection(r.status === 'delivered' ? 'delivered' : 'pending'); },
          }))}
          notices={allPending.slice(0, 8).map(r => ({
            id: `pending-${r.id}`,
            text: `Pending: ${r.test_name} for ${r.patients?.full_name ?? 'a patient'}`,
            at: r.created_at,
            run: () => { setSelId(r.id); setSection('pending'); },
          }))} />
        <button type="button" className="btn-ghost text-sm"
          onClick={() => { refreshAll(); say('Lab sections refreshed.'); }}>Refresh</button>
      </div>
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
      <div className="flex flex-wrap gap-2">
        <label className="text-sm flex-1 min-w-44">Filter queue
          <input className="input mt-1" type="search" placeholder="Test or patient…"
            value={queueSearch} onChange={e => setQueueSearch(e.target.value)} /></label>
        <label className="text-sm">Order
          <select className="input mt-1" value={queueSort}
            onChange={e => setQueueSort(e.target.value as 'oldest' | 'newest')}>
            <option value="oldest">Oldest first</option>
            <option value="newest">Newest first</option>
          </select></label>
      </div>
      {reqs.data === null && (reqs.error
        ? <LoadError message={reqs.error} onRetry={refreshAll} />
        : <p className="text-sm text-sky2-200">Loading…</p>)}
      {reqs.data !== null && pending.length === 0 && <p className="text-sm text-sky2-200">
        No pending requests. Signed requests sent to this lab appear here live;
        delivered ones move to Delivered Results.</p>}
      {pending
        .filter(r => `${r.test_name} ${r.patients?.full_name ?? ''}`
          .toLowerCase().includes(queueSearch.trim().toLowerCase()))
        .sort((a, b) => queueSort === 'oldest'
          ? +new Date(a.created_at) - +new Date(b.created_at)
          : +new Date(b.created_at) - +new Date(a.created_at))
        .map(row)}
      {pending.length > 0 && pending.filter(r =>
        `${r.test_name} ${r.patients?.full_name ?? ''}`
          .toLowerCase().includes(queueSearch.trim().toLowerCase())).length === 0 &&
        <p className="text-sm text-sky2-200">No pending requests match “{queueSearch}”.</p>}
    </div>}
    {section === 'pending' && sel && sel.status !== 'delivered' && <div className="card space-y-3">
      <h3 className="font-semibold">Deliver result: {sel.test_name} for {sel.patients?.full_name ?? 'patient (sample data)'}</h3>
      <p className="text-xs text-baby">sample data, status {sel.status}</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm">Result value<input className="input mt-1" inputMode="decimal" value={value}
          onChange={e => setValue(e.target.value)} /></label>
        <label className="block text-sm">Unit<input className="input mt-1" value={unit}
          placeholder="%, mg/dL…" onChange={e => setUnit(e.target.value)} /></label>
        <label className="block text-sm">Reference range<input className="input mt-1" value={reference}
          placeholder="below 5.7%" onChange={e => setReference(e.target.value)} /></label>
      </div>
      <p className="text-sm text-sky2-200">
        {catalogFor(sel.test_name)
          ? `Unit and reference prefilled for ${sel.test_name}. Edit them if this lab reports differently.`
          : 'No catalog entry for this test, so enter the unit and reference this lab uses.'}
        {value.trim() && reference.trim() && <> {' '}<FlagChip value={value} reference={reference} /></>}
      </p>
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
          <span className="text-xs text-baby">, delivered{res ? ` ${when(res.issued_at)}` : ''}, in patient record
            {res && turnaroundLabel(r.created_at, res.issued_at)
              ? `, ${turnaroundLabel(r.created_at, res.issued_at)}` : ''}</span>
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
  const consents = useLoad(
    () => me.data ? myConsents(me.data.id) : Promise.resolve([]), say, [me.data?.id]);
  const directory = useLoad(doctorDirectory, say);
  const [confirm, setConfirm] = useState<{
    title: string; body: string; label: string; run: () => Promise<void>;
  } | null>(null);
  const [lang, setLang] = useState<PatientLang>(() =>
    (localStorage.getItem('medlink-patient-lang') as PatientLang) || 'en');
  const t = PATIENT_STRINGS[lang];
  const [allergies, setAllergies] = useState('');
  const [currentMeds, setCurrentMeds] = useState('');
  const [healthLoaded, setHealthLoaded] = useState(false);
  useEffect(() => {
    if (me.data && !healthLoaded) {
      setAllergies(me.data.allergies ?? '');
      setCurrentMeds(me.data.current_medications ?? '');
      setHealthLoaded(true);
    }
  }, [me.data, healthLoaded]);
  const corrections = useLoad(
    () => me.data ? myCorrections(me.data.id) : Promise.resolve([]), say, [me.data?.id]);
  const [correctionField, setCorrectionField] = useState('Record');
  const [correctionMsg, setCorrectionMsg] = useState('');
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
  const completeness = [
    { label: t.allergies, done: !!allergies.trim() },
    { label: t.currentMeds, done: !!currentMeds.trim() },
    { label: t.results, done: (record.data?.results.length ?? 0) > 0 },
    { label: t.prescriptions, done: (record.data?.prescriptions.length ?? 0) > 0 },
    { label: t.doctors, done: (doctors.data?.length ?? 0) > 0 },
  ];
  const completePct = Math.round(
    completeness.filter(c => c.done).length / completeness.length * 100);
  const latestRx = record.data?.prescriptions[0];
  return (<div dir={lang === 'ar' ? 'rtl' : 'ltr'} lang={lang}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-2xl font-bold">{t.record}: {me.data.full_name}</h2>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-ghost text-sm"
          aria-pressed={lang === 'ar'}
          onClick={() => {
            const next = lang === 'ar' ? 'en' : 'ar';
            setLang(next);
            try { localStorage.setItem('medlink-patient-lang', next); } catch { /* ignore */ }
          }}>{lang === 'ar' ? 'English' : 'العربية'}</button>
      <WorkspaceTools scope="my record"
        searchItems={[
          ...(record.data?.results ?? []).map(r => ({
            id: `my-result-${r.id}`,
            label: `${r.lab_requests?.test_name ?? 'Result'} ${r.value}${r.unit ?? ''}`,
            hint: 'My result', run: () => setSection('results'),
          })),
          ...(doctors.data ?? []).map(c => ({
            id: `my-doctor-${c.id}`, label: c.doctors?.full_name ?? 'Doctor',
            hint: 'Doctor with my consent', run: () => setSection('doctors'),
          })),
          { id: 'go-sharing', label: 'Share my record', hint: 'QR share with expiry',
            run: () => setSection('sharing') },
        ]}
        notices={[
          ...(record.data?.results ?? []).slice(0, 6).map(r => ({
            id: `my-delivered-${r.id}`,
            text: `${r.lab_requests?.test_name ?? 'Result'} ${r.value}${r.unit ?? ''} delivered to your record`,
            at: r.issued_at, run: () => setSection('results'),
          })),
          ...(log.data ?? []).slice(0, 4).map(a => ({
            id: `access-${a.id}`, text: `Record access: ${a.actor}, ${a.action}`,
            at: a.created_at, run: () => setSection('sharing'),
          })),
        ]} />
      </div>
    </div>
    <SectionLayout label="Patient sections" active={section} onSelect={setSection}
      context={<>Your record, <b>{me.data.full_name}</b>. You control consent and sharing, sample data</>} sections={[
      { id: 'record', label: t.record, badge: record.data
        ? record.data.visits.length + record.data.results.length : 0 },
      { id: 'results', label: t.results, badge: record.data?.results.length ?? 0 },
      { id: 'prescriptions', label: t.prescriptions, badge: record.data?.prescriptions.length ?? 0 },
      { id: 'doctors', label: t.doctors, badge: doctors.data?.length ?? 0 },
      { id: 'emergency', label: t.emergency },
      { id: 'sharing', label: t.sharing, badge: (shares.data ?? [])
        .filter(sh => !sh.revoked_at && +new Date(sh.expires_at) > Date.now()).length },
    ]}>
    {section === 'record' && <div className="card space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">{t.timeline}: {me.data.full_name}</h3>
        <button type="button" className="btn-ghost text-sm" onClick={printSheet}>
          {t.printSummary}</button>
      </div>
      <p className="text-xs text-sky2-200">New lab results appear here automatically; use Refresh if you are waiting for one.</p>
      {recordBar}
      {recordState ?? (record.data && <TimelineList data={record.data} />)}
    </div>}
    {section === 'record' && <div className="grid gap-5 lg:grid-cols-2 items-start">
      <div className="card space-y-3">
        <h3 className="font-semibold">{t.completeness}: {completePct}%</h3>
        <span className="meter-track" role="img" aria-label={`${t.completeness} ${completePct}%`}>
          <span className="meter-fill" style={{ width: `${completePct}%` }} /></span>
        <ul className="text-sm space-y-1">
          {completeness.map(c => <li key={c.label}>
            {c.done ? '✓' : '○'} {c.label}{c.done ? '' : ', missing'}</li>)}
        </ul>
        <button type="button" className="btn-ghost text-sm" onClick={() => {
          const blob = new Blob([JSON.stringify({
            patient: me.data!.full_name, allergies, currentMedications: currentMeds,
            visits: record.data?.visits ?? [], prescriptions: record.data?.prescriptions ?? [],
            results: record.data?.results ?? [], sampleData: true,
          }, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url; a.download = 'medlink-my-record.json'; a.click();
          URL.revokeObjectURL(url);
          say('Record exported as JSON, sample data.');
        }}>{t.exportRecord}</button>
      </div>
      <div className="card space-y-3">
        <h3 className="font-semibold">{t.healthTitle}</h3>
        <label className="block text-sm">{t.allergies}
          <input className="input mt-1" value={allergies} placeholder="Penicillin, peanuts…"
            onChange={e => setAllergies(e.target.value)} /></label>
        <label className="block text-sm">{t.currentMeds}
          <input className="input mt-1" value={currentMeds}
            placeholder="Metformin 1000 mg twice daily…"
            onChange={e => setCurrentMeds(e.target.value)} /></label>
        <button type="button" className="btn text-sm" onClick={async () => {
          try {
            await updateMyHealth(me.data!.id, allergies, currentMeds);
            say('Health details saved. Your doctor sees them with your consent, and they print on prescriptions.');
          } catch (e) { say(readable(e instanceof Error ? e.message : 'Save failed')); }
        }}>{t.saveHealth}</button>
      </div>
      <div className="card space-y-3">
        <h3 className="font-semibold">{t.errorButton}</h3>
        <label className="block text-sm">Where is the error?
          <select className="input mt-1" value={correctionField}
            onChange={e => setCorrectionField(e.target.value)}>
            <option>Record</option><option>Result</option><option>Prescription</option>
            <option>Name or date of birth</option><option>Allergies or medications</option>
          </select></label>
        <label className="block text-sm">What should it say?
          <textarea className="input mt-1" rows={3} value={correctionMsg}
            placeholder="Describe the error and the correct information"
            onChange={e => setCorrectionMsg(e.target.value)} /></label>
        <button type="button" className="btn text-sm" onClick={async () => {
          if (correctionMsg.trim().length < 5) { say('Describe the error first, so the admin can fix the right thing.'); return; }
          try {
            await createCorrection(me.data!.id, correctionField, correctionMsg.trim());
            setCorrectionMsg(''); corrections.reload();
            say('Correction request sent. The admin sees it in the correction log.');
          } catch (e) { say(readable(e instanceof Error ? e.message : 'Send failed')); }
        }}>{t.errorButton}</button>
        {(corrections.data ?? []).map(c => <p key={c.id} className="text-sm">
          <b>{c.field_ref}</b>: {c.message}
          <span className="block text-xs text-baby">{c.status}, {when(c.created_at)}</span></p>)}
      </div>
      <div className="card space-y-3">
        <h3 className="font-semibold">{t.reminders}</h3>
        {latestRx?.items.length
          ? latestRx.items.map((m, i) => <p key={i} className="text-sm">
              <b>{m.name}</b> {m.dose}, {m.frequency}</p>)
          : <p className="text-sm text-sky2-200">{t.noPrescriptions}</p>}
        <p className="text-xs text-baby">From your latest signed prescription, display only.
          Follow your doctor instructions, not this list alone.</p>
      </div>
    </div>}
    {section === 'emergency' && <div className="card space-y-3">
      <h3 className="font-semibold">{t.emergency}: {me.data.full_name}</h3>
      <p className="text-sm"><b>{t.allergies}:</b> {allergies.trim() || 'None recorded'}</p>
      <p className="text-sm"><b>{t.currentMeds}:</b> {currentMeds.trim() || 'None recorded'}</p>
      <p className="text-sm"><b>{t.doctors}:</b>{' '}
        {(doctors.data ?? []).map(c => c.doctors?.full_name).filter(Boolean).join(', ') || 'None with consent'}</p>
      <p className="text-sm"><b>{t.results}:</b>{' '}
        {(record.data?.results ?? []).slice(0, 3)
          .map(r => `${r.lab_requests?.test_name ?? 'Result'} ${r.value}${r.unit ?? ''}`)
          .join(', ') || 'None yet'}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn text-sm" onClick={() => setSection('sharing')}>{t.createQr}</button>
        <button type="button" className="btn-ghost text-sm" onClick={printSheet}>{t.printCard}</button>
      </div>
      <p className="text-xs text-baby">{t.sample}. Show this card with your QR share in an emergency.</p>
    </div>}
    {section === 'results' && <div className="space-y-5">
      <PatientTrend results={record.data?.results ?? []} />
      <div className="card space-y-3">
      <h3 className="font-semibold">{t.myResults} ({record.data?.results.length ?? 0})</h3>
      {recordBar}
      {recordState}
      {record.data !== null && record.data.results.length === 0 &&
        <p className="text-sm text-sky2-200">No results yet. Lab results delivered to your record appear here in one place.</p>}
      {record.data?.results.map(r =>
        <ResultCard key={r.id} result={r} patientName={me.data!.full_name}
          previous={previousOf(record.data!.results, r)} />)}
      </div></div>}
    {section === 'prescriptions' && <div className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">My prescriptions</h3>
        <button type="button" className="btn-ghost text-sm" onClick={printSheet}>
          {t.printPrescriptions}</button>
      </div>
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
        <h3 className="font-semibold">My doctors and consent</h3>
        <button type="button" className="btn-ghost text-sm"
          onClick={() => { doctors.reload(); consents.reload(); directory.reload(); say('Doctors refreshed.'); }}>Refresh</button>
      </div>
      <p className="text-sm text-sky2-200">Only doctors with your active consent can see your
        record. Grant or revoke consent here, it takes effect at once.</p>
      {directory.data === null && (directory.error
        ? <LoadError message={directory.error} onRetry={directory.reload} />
        : <Skeleton label="Loading doctors" />)}
      {directory.data !== null && directory.data.length === 0 &&
        <p className="text-sm text-sky2-200">No doctors are registered yet. Approved doctors appear here for you to grant consent.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {(directory.data ?? []).map(d => {
          const consent = (consents.data ?? []).find(c => c.doctors?.id === d.id);
          const active = !!consent && !consent.revoked_at;
          return <div key={d.id} className="rounded-xl px-4 py-3 border border-sky2-400/25 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <b>{d.full_name}</b>
              <span className={active ? 'flag-chip is-inside' : 'status-chip'}>
                {active ? '✓ Active consent' : 'No consent'}</span>
            </div>
            <span className="block text-xs text-baby">
              {d.clinics?.name ?? 'Clinic not listed'}
              {active && consent ? `, consent since ${when(consent.granted_at)}` : ''}, sample data</span>
            {active && consent
              ? <button type="button" className="btn-ghost text-sm" onClick={() => setConfirm({
                  title: `Revoke consent for ${d.full_name}?`,
                  body: 'This doctor loses access to your record at once, including past visits and results. You can grant consent again later.',
                  label: 'Revoke consent',
                  run: async () => {
                    try {
                      await revokeConsent(consent.id);
                      say(`Consent revoked for ${d.full_name}.`);
                      doctors.reload(); consents.reload();
                    } catch (e) { say(readable(e instanceof Error ? e.message : 'Revoke failed')); }
                  },
                })}>Revoke consent</button>
              : <button type="button" className="btn text-sm" onClick={async () => {
                  try {
                    await grantConsent(me.data!.id, d.id);
                    say(`Consent granted to ${d.full_name}. They can now see your record.`);
                    doctors.reload(); consents.reload();
                  } catch (e) { say(readable(e instanceof Error ? e.message : 'Grant failed')); }
                }}>Grant consent</button>}
          </div>;
        })}
      </div>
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
      <button className="btn" disabled={busy} onClick={makeShare}>{busy ? 'Creating…' : t.createQr}</button>
      {qr && share && <div className="space-y-2" role="status">
        <p className="text-sm rounded-xl px-3 py-2 bg-navy-700 ring-1 ring-emerald-300/50">
          ✓ Share created. Anyone with this QR/link can view until it expires; every view is logged below.</p>
        <img src={qr} alt="Share QR code" width={176} height={176} className="rounded-xl w-44 h-44" />
        <p className="text-sm break-all">{location.origin}/share/{share.token}</p>
        <p className="text-xs text-baby">Expires {when(share.expires_at)}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-ghost text-sm" onClick={async () => {
            try { await navigator.clipboard.writeText(`${location.origin}/share/${share.token}`); say('Share link copied.'); }
            catch { say('Copy failed. Select the link text and copy it manually.'); }
          }}>{t.copyLink}</button>
          <button type="button" className="btn-ghost text-sm" onClick={printSheet}>
            {t.printCard}</button>
        </div></div>}
      <div><b className="text-sm">{t.myShares}</b>
        {shares.data === null && (shares.error
          ? <LoadError message={shares.error} onRetry={shares.reload} />
          : <p className="text-sm text-sky2-200">Loading shares…</p>)}
        {shares.data !== null && shares.data.length === 0 &&
          <p className="text-sm text-sky2-200">No shares yet. Create a QR share above.</p>}</div>
      {!!shares.data?.length && <div>
        {shares.data.map(sh => <p key={sh.id} className="text-sm break-all">
          …{sh.token.slice(-6)}, expires {when(sh.expires_at)}{sh.revoked_at ? ', revoked' : ''}
          {!sh.revoked_at && <button type="button" className="ml-2 text-sky2-300 underline"
            onClick={() => setConfirm({
              title: 'Revoke this share?',
              body: 'The QR and link stop working at once. Anyone who already viewed your record keeps what they saw, and every view stays in your access log.',
              label: 'Revoke share',
              run: async () => {
                try { await revokeShare(sh.id); say('Share revoked.'); shares.reload(); }
                catch (e) { say(readable(e instanceof Error ? e.message : 'Revoke failed')); }
              },
            })}>revoke</button>}</p>)}</div>}
      <div><b className="text-sm">Access log</b>
        {log.data === null
          ? (log.error
              ? <LoadError message={log.error} onRetry={log.reload} />
              : <p className="text-sm text-sky2-200">Loading access log…</p>)
          : log.data.length
            ? log.data.map(a => <p key={a.id} className="text-sm">{a.actor}, {a.action}, {when(a.created_at)}</p>)
            : <p className="text-sm text-sky2-200">No accesses logged yet.</p>}</div>
      </div></div>}
    </SectionLayout>
    <PrintSheet title={`Record summary: ${me.data.full_name}`}
      subtitle="Signed visits, prescriptions and delivered results, sample data">
      <h2>Signed visits</h2>
      {record.data?.visits.length
        ? <table><thead><tr><th scope="col">Date</th><th scope="col">Note</th></tr></thead>
            <tbody>{record.data.visits.map(v => <tr key={v.id}>
              <td>{when(v.signed_at ?? v.created_at)}</td><td>{v.note ?? 'Visit note'}</td></tr>)}</tbody></table>
        : <p>No signed visits yet.</p>}
      <h2>Prescriptions</h2>
      {record.data?.prescriptions.length
        ? <table><thead><tr><th scope="col">Date</th><th scope="col">Medicines</th></tr></thead>
            <tbody>{record.data.prescriptions.map(rx => <tr key={rx.id}>
              <td>{when(rx.created_at)}</td>
              <td>{rx.items.map(m => `${m.name} ${m.dose}, ${m.frequency}`).join('; ') || 'None listed'}</td></tr>)}</tbody></table>
        : <p>No signed prescriptions yet.</p>}
      <h2>Lab results</h2>
      {record.data?.results.length
        ? <table><thead><tr><th scope="col">Test</th><th scope="col">Value</th>
            <th scope="col">Reference</th><th scope="col">Issued</th></tr></thead>
            <tbody>{record.data.results.map(r => <tr key={r.id}>
              <td>{r.lab_requests?.test_name ?? 'Lab result'}</td>
              <td>{r.value}{r.unit ?? ''}</td><td>{r.reference_range ?? 'Not stated'}</td>
              <td>{when(r.issued_at)}</td></tr>)}</tbody></table>
        : <p>No delivered results yet.</p>}
      {qr && share && <>
        <h2>Share card</h2>
        <img className="print-qr" src={qr} alt="" />
        <p>{location.origin}/share/{share.token}</p>
        <p>Expires {when(share.expires_at)}. Every view is logged in the patient record.</p>
      </>}
    </PrintSheet>
    {latestRx && <PrescriptionSheet clinic="Sample Clinic" doctor="Doctor (signed in MedLink)"
      patient={me.data.full_name} date={when(latestRx.created_at)}
      meds={latestRx.items} allergies={allergies} currentMeds={currentMeds} />}
    {confirm && <ConfirmDialog title={confirm.title} body={confirm.body}
      confirmLabel={confirm.label}
      onCancel={() => setConfirm(null)}
      onConfirm={async () => { const run = confirm.run; setConfirm(null); await run(); }} />}
  </div>);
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
  const corrections = useLoad(adminCorrections, say);
  const openCorrections = (corrections.data ?? []).filter(c => c.status === 'open');
  const [clinicFor, setClinicFor] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState('');
  const [newClinic, setNewClinic] = useState('');
  const [newLab, setNewLab] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [confirmReject, setConfirmReject] = useState<Profile | null>(null);
  const pending = (profiles.data ?? []).filter(p => p.status === 'pending');
  const shownUsers = (profiles.data ?? []).filter(p =>
    (roleFilter === 'all' || p.role === roleFilter) &&
    (statusFilter === 'all' || p.status === statusFilter) &&
    p.display_name.toLowerCase().includes(userSearch.trim().toLowerCase()));
  const refreshAll = () => {
    overview.reload(); profiles.reload(); clinics.reload(); labs.reload(); activity.reload(); corrections.reload();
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
      <div className="flex flex-wrap gap-2">
        <WorkspaceTools scope="admin workspace"
          searchItems={(profiles.data ?? []).map(p => ({
            id: `user-${p.id}`, label: p.display_name, hint: `${p.role}, ${p.status}`,
            run: () => { setUserSearch(p.display_name); setSection('users'); },
          }))}
          notices={[...openCorrections.map(c => ({
            id: `correction-${c.id}`,
            text: `Correction request: ${c.field_ref} from ${c.patients?.full_name ?? 'a patient'}`,
            at: c.created_at, run: () => setSection('corrections'),
          })), ...pending.map(p => ({
            id: `approval-${p.id}`,
            text: `${p.display_name} signed up as ${p.role} and waits for approval`,
            at: p.created_at ?? new Date().toISOString(),
            run: () => setSection('approvals'),
          }))]} />
        <button type="button" className="btn-ghost text-sm"
          onClick={() => { refreshAll(); say('Admin sections refreshed.'); }}>Refresh</button>
      </div>
    </div>
    <SectionLayout label="Admin sections" active={section} onSelect={setSection}
      context={<>Admin workspace, <b>{pending.length} waiting for approval</b>, sample data</>}
      sections={[
        { id: 'overview', label: 'Overview' },
        { id: 'approvals', label: 'Approvals', badge: pending.length },
        { id: 'users', label: 'Users', badge: profiles.data?.length ?? 0 },
        { id: 'places', label: 'Clinics & Labs' },
        { id: 'corrections', label: 'Correction Requests', badge: openCorrections.length },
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
        <div className="flex justify-end">
          <button type="button" className="btn-ghost text-sm" onClick={() => {
            downloadCsv('medlink-overview.csv', [
              ['Metric', 'Count'],
              ['Patients', String(o.patients)], ['Doctors', String(o.doctors)],
              ['Labs', String(o.labs)], ['Clinics', String(o.clinics)],
              ['Signed visits', String(o.visitsSigned)], ['Draft visits', String(o.visitsDraft)],
              ['Pending lab requests', String(o.requestsPending)],
              ['Delivered lab requests', String(o.requestsDelivered)],
              ['Active shares', String(o.sharesActive)],
              ['Waiting approval', String(o.pendingApprovals)],
            ]);
            say('Overview CSV downloaded, sample data.');
          }}>Export overview CSV</button>
        </div>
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
            onClick={() => setConfirmReject(p)}>Reject</button>
        </div>
      </div>)}
    </div>}
    {section === 'users' && <div className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Users ({shownUsers.length} of {profiles.data?.length ?? 0})</h3>
        <button type="button" className="btn-ghost text-sm" onClick={() => {
          downloadCsv('medlink-users.csv', [
            ['Name', 'Role', 'Status', 'Joined'],
            ...shownUsers.map(p => [p.display_name, p.role, p.status, p.created_at ?? '']),
          ]);
          say('Users CSV downloaded, sample data.');
        }}>Export CSV</button>
      </div>
      <div className="flex flex-wrap gap-2">
        <label className="text-sm flex-1 min-w-44">Search users
          <input className="input mt-1" type="search" placeholder="Name…"
            value={userSearch} onChange={e => setUserSearch(e.target.value)} /></label>
        <label className="text-sm">Role
          <select className="input mt-1" value={roleFilter} onChange={e => setRoleFilter(e.target.value)}>
            <option value="all">All roles</option><option value="patient">Patient</option>
            <option value="doctor">Doctor</option><option value="lab">Lab</option>
            <option value="admin">Admin</option>
          </select></label>
        <label className="text-sm">Status
          <select className="input mt-1" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="all">All statuses</option><option value="active">Active</option>
            <option value="pending">Pending</option><option value="rejected">Rejected</option>
          </select></label>
      </div>
      {profiles.data === null && loadState(profiles.error, profiles.reload, 'users')}
      {profiles.data !== null && shownUsers.length === 0 &&
        <p className="text-sm text-sky2-200">No users match these filters. Clear the search or pick another role or status.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {shownUsers.map(p => <div key={p.id}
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
    {section === 'corrections' && <div className="card space-y-3">
      <h3 className="font-semibold">Correction requests ({openCorrections.length} open)</h3>
      <p className="text-sm text-sky2-200">Patients report errors in their data here.
        Fix the record, then mark the request resolved.</p>
      {corrections.data !== null && corrections.data.length === 0 &&
        <p className="text-sm text-sky2-200">No correction requests yet. They appear here when a patient reports an error.</p>}
      {(corrections.data ?? []).map(c => <div key={c.id}
        className="rounded-xl px-4 py-3 border border-sky2-400/25 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <b>{c.patients?.full_name ?? 'Patient (sample data)'}, {c.field_ref}</b>
          <span className={c.status === 'open' ? 'status-chip is-pending' : 'status-chip is-active'}>{c.status}</span>
        </div>
        <p className="text-sm">{c.message}</p>
        <p className="text-xs text-baby">{when(c.created_at)}{c.resolved_at ? `, resolved ${when(c.resolved_at)}` : ''}</p>
        {c.status === 'open' && <button type="button" className="btn text-sm" onClick={async () => {
          try { await resolveCorrection(c.id); say('Correction request resolved.'); corrections.reload(); }
          catch (e) { say(readable(e instanceof Error ? e.message : 'Resolve failed')); }
        }}>Mark resolved</button>}
      </div>)}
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
    {confirmReject && <ConfirmDialog
      title={`Reject ${confirmReject.display_name}?`}
      body={`This ${confirmReject.role} account will not be approved and cannot see any MedLink record. They would need to sign up again to be reconsidered.`}
      confirmLabel="Reject account"
      onCancel={() => setConfirmReject(null)}
      onConfirm={async () => { const p = confirmReject; setConfirmReject(null); await act(p, 'reject'); }} />}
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
  const [demoCorrections, setDemoCorrections] = useState([
    { id: 'c1', patient: 'Sara Sample', field: 'Result', message: 'HbA1c date looks wrong (sample data)', status: 'open' },
  ]);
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
        { id: 'corrections', label: 'Correction Requests',
          badge: demoCorrections.filter(c => c.status === 'open').length },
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
    {section === 'corrections' && <div className="card space-y-3">
      <h3 className="font-semibold">Correction requests</h3>
      {demoCorrections.map(c => <div key={c.id}
        className="rounded-xl px-4 py-3 border border-sky2-400/25 space-y-2">
        <b>{c.patient}, {c.field}</b>
        <p className="text-sm">{c.message}</p>
        <span className={c.status === 'open' ? 'status-chip is-pending' : 'status-chip is-active'}>{c.status}</span>
        {c.status === 'open' && <div><button type="button" className="btn text-sm" onClick={() => {
          setDemoCorrections(demoCorrections.map(x => x.id === c.id ? { ...x, status: 'resolved' } : x));
          say('Correction request resolved (demo).');
        }}>Mark resolved</button></div>}
      </div>)}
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
