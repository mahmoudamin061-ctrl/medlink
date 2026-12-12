import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import Logo from './components/Logo';
import { DEMO_ACCOUNTS, READY_TRANSCRIPT, READY_DRAFT, type Role } from './lib/demo';
import { supabase, supabaseConfigured, signIn } from './lib/supabase';
import { canSendToLab, signVisit, sendLabRequest } from './lib/rules.js';
import {
  fetchProfile, myDoctorRowId, myPatientRow, doctorPatients, patientTimeline,
  signAndSendVisit, labRequests, labDeliveredResults, deliverResult,
  subscribeLabRequestsLive, subscribeRecordLive,
  createShare, revokeShare, myShares, myAccessLog, readable,
  type Profile, type PatientRow, type LabRequestRow, type LabResultRow,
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
    const load = async (uid: string | undefined) => {
      if (!uid) { if (alive) { setProfile(null); setChecking(false); } return; }
      try { const p = await fetchProfile(uid); if (alive) { setProfile(p); setProfileError(''); } }
      catch (e) { if (alive) setProfileError(readable(e instanceof Error ? e.message : 'Profile load failed')); }
      finally { if (alive) setChecking(false); }
    };
    void supabase.auth.getSession().then(({ data }) => load(data.session?.user.id));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      if (session?.user.id) void load(session.user.id);
      else if (alive) { setProfile(null); setChecking(false); }
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signOut = async () => {
    setRole(null); setS(initial); setProfileError('');
    if (profile && supabase) { await supabase.auth.signOut(); setProfile(null); }
  };

  if (checking) return <div className="min-h-dvh grid place-items-center"><Logo size={44} /></div>;
  if (!role && !profile && profileError) return (
    <div className="min-h-dvh grid place-items-center p-5"><div className="card max-w-md w-full space-y-3">
      <Logo size={44} /><h1 className="text-xl font-bold">Signed in, but your profile could not load</h1>
      <p className="text-sm text-sky2-200">{profileError}</p>
      <p className="text-sm text-sky2-200">This usually means the account has no MedLink profile yet, or the connection dropped.</p>
      <div className="flex gap-2">
        <button className="btn" onClick={() => window.location.reload()}>↻ Try again</button>
        <button className="btn-ghost" onClick={signOut}>Sign out</button>
      </div></div></div>);
  if (!role && !profile) return <Login onPick={setRole} say={say} toast={toast} />;
  const liveRole = profile?.role;
  return (
    <div className="min-h-dvh">
      <header className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-b border-sky2-400/20 sticky top-0 bg-navy-900/95 z-10">
        <Logo /><div className="flex items-center gap-3 text-sm">
          <span className="text-baby capitalize">{profile ? `${profile.display_name} · ${liveRole}` : `${role} · demo account`}</span>
          <span className="text-xs bg-navy-700 rounded-full px-2 py-1">{profile ? 'Live · sample data' : 'Demo mode · sample data'}</span>
          <button className="btn-ghost" onClick={signOut}>Sign out</button>
        </div></header>
      <main className="max-w-5xl mx-auto p-5 space-y-5">
        <p className="text-sm text-sky2-200 rounded-xl border border-sky2-400/25 px-4 py-2">
          {(liveRole ?? role) === 'doctor' && 'Next step: choose a patient, record the visit with consent, edit the draft, then sign & send.'}
          {(liveRole ?? role) === 'lab' && 'Next step: open a pending request, enter the result, and deliver it to the patient record.'}
          {(liveRole ?? role) === 'patient' && 'Your signed visits and lab results appear in the timeline. You control sharing below.'}
          {(liveRole ?? role) === 'admin' && 'Admin account. Access for every role stays enforced by Row Level Security.'}
        </p>
        {profile && liveRole === 'doctor' && <LiveDoctor profile={profile} say={say} />}
        {profile && liveRole === 'lab' && <LiveLab profile={profile} say={say} />}
        {profile && liveRole === 'patient' && <LivePatient profile={profile} say={say} />}
        {profile && liveRole === 'admin' && <div className="card space-y-2">
          <h2 className="text-2xl font-bold">Admin</h2>
          <p className="text-sm text-sky2-200">Signed in as admin. Admin management screens live in the prototype;
            in this app, access stays enforced by Row Level Security for every role.</p></div>}
        {!profile && role === 'doctor' && <Doctor s={s} setS={setS} say={say} />}
        {!profile && role === 'lab' && <Lab s={s} setS={setS} say={say} />}
        {!profile && role === 'patient' && <Patient s={s} setS={setS} say={say} />}
        <p className="text-xs text-sky2-200/70">Concept prototype with sample data. No diagnosis or drug recommendations — the AI drafts, the doctor edits and signs. Audio is deleted in the proposed design after transcription. Goal: fewer repeated tests.</p>
      </main>
      {toast && <div role="status" aria-live="polite"
        className="fixed bottom-5 left-1/2 -translate-x-1/2 z-20 max-w-[92vw] bg-sky2-400 text-navy-900 font-semibold rounded-xl px-4 py-2 shadow-lg flex items-center gap-3">
        <span>{toast}</span>
        <button type="button" aria-label="Dismiss message" className="font-bold" onClick={() => setToast('')}>×</button>
      </div>}
    </div>);
}

function Login({ onPick, say, toast }: { onPick: (r: Role) => void; say: (m: string) => void; toast: string }) {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const realLogin = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!email.trim() || !password) { say('Enter your email and password.'); return; }
    setBusy(true);
    try { const { error } = await signIn(email.trim(), password); if (error) throw error; say('Signed in — loading your record…'); }
    catch (e) { say(readable(e instanceof Error ? e.message : 'Login failed')); }
    finally { setBusy(false); }
  };
  return (<div className="min-h-dvh grid place-items-center p-5"><div className="card max-w-md w-full space-y-4">
    <Logo size={44} /><p className="text-baby">One connected history.</p>
    <h1 className="text-2xl font-bold">Sign in</h1>
    <form className="space-y-3" onSubmit={realLogin}>
      <label className="block text-sm">Email
        <input className="input mt-1" type="email" autoComplete="username" placeholder="doctor@example.com"
          value={email} onChange={e => setEmail(e.target.value)} /></label>
      <label className="block text-sm">Password
        <input className="input mt-1" type="password" autoComplete="current-password" placeholder="Password"
          value={password} onChange={e => setPassword(e.target.value)} /></label>
      <button className="btn w-full" type="submit" disabled={!supabaseConfigured || busy}>
        {!supabaseConfigured ? 'Supabase not configured — use demo accounts' : busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
    <div className="border-t border-sky2-400/20 pt-3 space-y-2">
      <p className="text-sm text-sky2-200">Demo mode (sample data, works offline):</p>
      {DEMO_ACCOUNTS.map(a => <button key={a.role} className="btn-ghost w-full text-left" onClick={() => onPick(a.role)}>{a.label}<span className="block text-xs opacity-70">{a.email}</span></button>)}
    </div>{toast && <p className="text-sm text-baby">{toast}</p>}
  </div></div>);
}

/** Visible but not yet functional, per user request. */
function AddPatientButton({ say }: { say: (m: string) => void }) {
  return <button type="button" aria-disabled="true" title="Add patient — coming soon"
    className="btn-ghost opacity-50 cursor-not-allowed"
    onClick={() => say('Add patient is coming soon.')}>
    + Add patient <span className="text-xs">· Coming soon</span></button>;
}

function Doctor({ s, setS, say }: { s: State; setS: (f: (p: State) => State) => void; say: (m: string) => void }) {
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
    <div className="card"><div className="flex flex-wrap items-center justify-between gap-2 mb-2">
      <h3 className="font-semibold">My patients (with active consent)</h3><AddPatientButton say={say} /></div>
      <p className="rounded-xl px-3 py-2 bg-navy-700 ring-2 ring-sky2-400">Sara Sample{' '}
        <span className="text-xs text-baby">sample data · Selected</span></p></div>
    <div className="card space-y-3"><h3 className="font-semibold">Visit — Sara Sample</h3>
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
          {s.visit.status === 'signed' ? `Signed ${s.visit.signedAt?.slice(11, 16)} — sent to lab` : 'Sign & send'}</button>
        {!canSendToLab(s.visit) && <p className="text-xs text-baby">Unsigned drafts are never sent.</p>}</>}
    </div></>);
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
  const [value, setValue] = useState('8.1'); const [file, setFile] = useState('');
  if (!s.request) return <><h2 className="text-2xl font-bold">Lab queue</h2>
    <div className="card">No requests yet. Signed requests sent to this lab appear here live (Supabase Realtime when configured).</div></>;
  const request = s.request;
  return (<><h2 className="text-2xl font-bold">Lab queue</h2>
    <div className="card space-y-3"><p><b>{s.request.test}</b> for Sara Sample <span className="text-xs text-baby">sample data · status {s.request.status}</span></p>
      <label className="block text-sm">Result value (%)<input className="input mt-1" value={value} onChange={e => setValue(e.target.value)} /></label>
      <p className="text-sm text-sky2-200">Reference: below 5.7%</p>
      <label className="block text-sm">Report file (optional)<input type="file" className="block mt-1 text-sm" onChange={e => setFile(e.target.files?.[0]?.name ?? '')} /></label>
      {file && <p className="text-sm">Report: {file}</p>}
      <button className="btn" disabled={!!s.result} onClick={() => {
        setS(p => ({ ...p, result: { value, issuedAt: new Date().toISOString() },
          request: p.request ? { ...p.request, status: 'delivered' } : p.request }));
        say(`Delivered ${request.test} ${value}% to Sara Sample — now visible in the patient record.`); }}>
        {s.result ? 'Delivered' : 'Upload & deliver result'}</button>
      {s.result && <p className="text-sm rounded-xl px-3 py-2 bg-navy-700 ring-1 ring-emerald-300/50">
        ✓ Delivered: {request.test} <b>{s.result.value}%</b> for Sara Sample — visible in the patient record.</p>}
    </div></>);
}

function Patient({ s, setS, say }: { s: State; setS: (f: (p: State) => State) => void; say: (m: string) => void }) {
  const [qr, setQr] = useState(''); const [hours, setHours] = useState(24);
  const makeShare = async () => {
    const token = Math.random().toString(36).slice(2, 12);
    const expiresAt = new Date(Date.now() + hours * 3600_000).toISOString();
    setS(p => ({ ...p, share: { token, expiresAt } }));
    setQr(await QRCode.toDataURL(`${location.origin}/share/${token}`));
    say(`Share link created, expires in ${hours}h.`);
  };
  return (<><h2 className="text-2xl font-bold">My record — Sara Sample</h2>
    <div className="card space-y-2"><h3 className="font-semibold">Timeline</h3>
      {s.visit.status === 'signed'
        ? <p className="text-sm">✓ Visit note &amp; prescription signed by the doctor</p>
        : <p className="text-sm text-sky2-200">No signed visits yet.</p>}
      {s.result && <p className="text-sm">✓ HbA1c <b className="text-sky2-300">{s.result.value}%</b>, issued by the lab (reference below 5.7%)</p>}
    </div>
    <div className="card space-y-3"><h3 className="font-semibold">Share my record</h3>
      <div className="flex gap-2">{[1, 24, 168].map(h =>
        <button key={h} className={hours === h ? 'btn' : 'btn-ghost'} onClick={() => setHours(h)}>{h === 168 ? '7 days' : `${h}h`}</button>)}</div>
      <button className="btn" onClick={makeShare}>Create QR share</button>
      {qr && s.share && <div className="space-y-2"><img src={qr} alt="Share QR code" className="rounded-xl w-44" />
        <p className="text-sm break-all">{location.origin}/share/{s.share.token}</p>
        <p className="text-xs text-baby">Expires {new Date(s.share.expiresAt).toLocaleString()}</p>
        <button className="btn-ghost" onClick={() => setS(p => ({ ...p, accessLog: [...p.accessLog, `Viewed via share · ${new Date().toLocaleTimeString()}`] }))}>
          Simulate a view (demo)</button></div>}
      {s.accessLog.length > 0 && <div><b className="text-sm">Access log</b>
        {s.accessLog.map((a, i) => <p key={i} className="text-sm">{a}</p>)}</div>}
    </div></>);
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
    <button type="button" className="btn-ghost text-sm" onClick={onRetry}>↻ Try again</button>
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
      ↻ Refresh</button></div>;
  if (!data) return <div className="space-y-2">{bar}
    {error ? <LoadError message={error} onRetry={reload} />
      : <p className="text-sm text-sky2-200">Loading timeline…</p>}</div>;
  const empty = !data.visits.length && !data.results.length;
  return <div className="space-y-2">{bar}
    {empty && <p className="text-sm text-sky2-200">No signed visits or results yet.</p>}
    {data.visits.map(v => <p key={v.id} className="text-sm">
      {v.status === 'signed' ? '✓' : '…'} Visit {v.status}
      {v.signed_at ? ` ${when(v.signed_at)}` : ''}{v.note ? ` — ${v.note}` : ''}</p>)}
    {data.prescriptions.map(rx => <p key={rx.id} className="text-sm">💊 Prescription: {
      rx.items.map(m => `${m.name} ${m.dose}, ${m.frequency}`).join('; ') || '—'}</p>)}
    {data.results.map(r => <p key={r.id} className="text-sm">✓ Result{' '}
      <b className="text-sky2-300">{r.value}{r.unit ?? ''}</b> issued by the lab {when(r.issued_at)}
      {r.reference_range ? ` (reference ${r.reference_range})` : ''}</p>)}
  </div>;
}

function LiveDoctor({ profile, say }: { profile: Profile; say: (m: string) => void }) {
  const patients = useLoad(doctorPatients, say);
  const [sel, setSel] = useState<PatientRow | null>(null);
  const [search, setSearch] = useState('');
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
    if (!note.trim()) { say('The visit note is empty — edit the draft before signing.'); return; }
    if (!labTest.trim()) { say('Enter the lab test to request, or it cannot be sent to the lab.'); return; }
    setBusy(true);
    try {
      const doctorRowId = await myDoctorRowId(profile.id);
      await signAndSendVisit({ doctorRowId, patientId: patient.id, transcript, note: note.trim(), meds, labTest: labTest.trim() });
      setDone(true); say(`Signed and sent to the lab for ${patient.full_name}. Nothing is sent unsigned.`);
    } catch (e) { say(readable(e instanceof Error ? e.message : 'Sign failed')); }
    finally { setBusy(false); }
  };
  return (<>
    <h2 className="text-2xl font-bold">Doctor dashboard</h2>
    <div className="card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Choose from my patients (with active consent)</h3>
        <div className="flex gap-2">
          <button type="button" className="btn-ghost text-sm"
            onClick={() => { patients.reload(); say('Patient list refreshed.'); }}>↻ Refresh</button>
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
              sample data{p.date_of_birth ? ` · born ${p.date_of_birth}` : ''} · active consent</span>
          </button>;
        })}
      </div>
      {patient && <p className="text-sm text-sky2-200">
        Selected patient: <b className="text-white">{patient.full_name}</b> — timeline and new visit below are for this patient.</p>}
    </div>
    {patient && <div className="card space-y-3"><h3 className="font-semibold">Timeline — {patient.full_name}</h3>
      <Timeline key={`${patient.id}-${String(done)}`} patientId={patient.id} say={say} /></div>}
    {patient && <div className="card space-y-3"><h3 className="font-semibold">New visit — {patient.full_name}</h3>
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
          {done ? 'Signed — sent to lab' : busy ? 'Signing…' : 'Sign & send'}</button>
        {!done && <p className="text-xs text-baby">Unsigned drafts are never sent.</p>}
        {done && <div className="rounded-xl px-3 py-2 bg-navy-700 ring-1 ring-emerald-300/50 space-y-2" role="status">
          <p className="text-sm">✓ Signed and sent to the lab for {patient.full_name}. The signed visit is in the
            timeline above; the lab result will appear there when delivered.</p>
          <button type="button" className="btn-ghost text-sm" onClick={() => {
            setDone(false); setConsent(false); setTranscript(''); setNote(''); setMeds([]); setLabTest('HbA1c');
          }}>Start another visit</button>
        </div>}</>}
    </div>}
  </>);
}

function LiveLab({ profile, say }: { profile: Profile; say: (m: string) => void }) {
  const reqs = useLoad(labRequests, say);
  const delivered = useLoad(labDeliveredResults, say);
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
  const pending = (reqs.data ?? []).filter(r => r.status !== 'delivered');
  const doneReqs = (reqs.data ?? []).filter(r => r.status === 'delivered');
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
      setSelId(sel.id);
      say(statusUpdated
        ? `Delivered ${sel.test_name} ${result.value}${result.unit ?? '%'} to ${patientName} — now visible in the patient record.`
        : `Delivered ${sel.test_name} ${result.value}${result.unit ?? '%'} to ${patientName} — visible in the patient record. Request status could not flip yet (needs migration 0005).`);
      refreshAll();
    } catch (e) { say(readable(e instanceof Error ? e.message : 'Deliver failed')); }
    finally { setBusy(false); }
  };
  const row = (r: LabRequestRow) => (
    <button key={r.id} type="button" onClick={() => setSelId(r.id)} aria-pressed={sel?.id === r.id}
      className={`block w-full text-left rounded-xl px-3 py-2 border ${sel?.id === r.id
        ? 'bg-navy-700 ring-2 ring-sky2-400 border-sky2-400' : 'border-sky2-400/25 hover:bg-navy-700/60'}`}>
      <b>{r.test_name}</b> for {r.patients?.full_name ?? 'patient (sample data)'}
      <span className="text-xs text-baby"> · {r.status} · {when(r.created_at)}</span>
    </button>);
  return (<>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-2xl font-bold">Lab queue</h2>
      <button type="button" className="btn-ghost text-sm"
        onClick={() => { refreshAll(); say('Lab queue refreshed.'); }}>↻ Refresh</button>
    </div>
    {confirmation && <div className="card ring-1 ring-emerald-300/60 space-y-1" role="status">
      <p className="font-semibold">✓ Delivered to the patient record</p>
      <p className="text-sm">{confirmation.test} <b className="text-sky2-300">
        {confirmation.value}{confirmation.unit}</b> for {confirmation.patientName},
        issued {when(confirmation.at)}. It is now visible in {confirmation.patientName}&rsquo;s
        record timeline and in the Delivered section below.</p>
    </div>}
    <div className="card space-y-2">
      <h3 className="font-semibold">Pending requests ({pending.length})</h3>
      {reqs.data === null && (reqs.error
        ? <LoadError message={reqs.error} onRetry={refreshAll} />
        : <p className="text-sm text-sky2-200">Loading…</p>)}
      {reqs.data !== null && pending.length === 0 && <p className="text-sm text-sky2-200">
        No pending requests. Signed requests sent to this lab appear here live;
        delivered ones move to the Delivered section below.</p>}
      {pending.map(row)}
    </div>
    {sel && sel.status !== 'delivered' && <div className="card space-y-3">
      <h3 className="font-semibold">Deliver result — {sel.test_name} for {sel.patients?.full_name ?? 'patient (sample data)'}</h3>
      <p className="text-xs text-baby">sample data · status {sel.status}</p>
      <label className="block text-sm">Result value (%)<input className="input mt-1" inputMode="decimal" value={value}
        onChange={e => setValue(e.target.value)} /></label>
      <p className="text-sm text-sky2-200">Reference: below 5.7%</p>
      <label className="block text-sm">Report file (optional)<input type="file" className="block mt-1 text-sm" onChange={e => setFile(e.target.files?.[0]?.name ?? '')} /></label>
      {file && <p className="text-sm">Report: {file}</p>}
      <button className="btn" disabled={busy} onClick={deliver}>
        {busy ? 'Delivering…' : 'Upload & deliver result'}</button>
      <p className="text-xs text-sky2-200">After delivery the result appears in the patient&rsquo;s
        record timeline and in the Delivered section below.</p>
    </div>}
    {sel && sel.status === 'delivered' && <div className="card space-y-1 ring-1 ring-emerald-300/40">
      <h3 className="font-semibold">✓ Delivered — {sel.test_name} for {sel.patients?.full_name ?? 'patient (sample data)'}</h3>
      {selResult
        ? <p className="text-sm">Result <b className="text-sky2-300">{selResult.value}{selResult.unit ?? ''}</b>,
            issued {when(selResult.issued_at)}
            {selResult.reference_range ? ` (reference ${selResult.reference_range})` : ''}.
            Visible in the patient record.</p>
        : <p className="text-sm text-sky2-200">Delivered. Tap Refresh if the value has not loaded yet.</p>}
    </div>}
    <div className="card space-y-2">
      <h3 className="font-semibold">Delivered ({doneReqs.length})</h3>
      {delivered.data === null && <p className="text-sm text-sky2-200">Loading delivered results…</p>}
      {reqs.data !== null && doneReqs.length === 0 &&
        <p className="text-sm text-sky2-200">Nothing delivered yet. Results you deliver will be listed here.</p>}
      {doneReqs.map(r => {
        const res = delivered.data?.find(x => x.request_id === r.id);
        return <button key={r.id} type="button" onClick={() => setSelId(r.id)} aria-pressed={sel?.id === r.id}
          className={`block w-full text-left rounded-xl px-3 py-2 border ${sel?.id === r.id
            ? 'bg-navy-700 ring-2 ring-sky2-400 border-sky2-400' : 'border-sky2-400/25 hover:bg-navy-700/60'}`}>
          ✓ <b>{r.test_name}</b> for {r.patients?.full_name ?? res?.patients?.full_name ?? 'patient (sample data)'}
          {res && <span> — <b className="text-sky2-300">{res.value}{res.unit ?? ''}</b></span>}
          <span className="text-xs text-baby"> · delivered{res ? ` ${when(res.issued_at)}` : ''} · in patient record</span>
        </button>;
      })}
    </div>
  </>);
}

function LivePatient({ profile, say }: { profile: Profile; say: (m: string) => void }) {
  const me = useLoad(() => myPatientRow(profile.id), say);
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
  return (<><h2 className="text-2xl font-bold">My record — {me.data.full_name}</h2>
    <div className="card space-y-2"><h3 className="font-semibold">Timeline — {me.data.full_name}</h3>
      <p className="text-xs text-sky2-200">New lab results appear here automatically; use Refresh if you are waiting for one.</p>
      <Timeline patientId={me.data.id} say={say} notify /></div>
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
          catch { say('Copy failed — select the link text and copy it manually.'); }
        }}>Copy share link</button></div>}
      {!!shares.data?.length && <div><b className="text-sm">My shares</b>
        {shares.data.map(sh => <p key={sh.id} className="text-sm break-all">
          …{sh.token.slice(-6)} · expires {when(sh.expires_at)}{sh.revoked_at ? ' · revoked' : ''}
          {!sh.revoked_at && <button type="button" className="ml-2 text-sky2-300 underline"
            onClick={async () => {
              try { await revokeShare(sh.id); say('Share revoked.'); shares.reload(); }
              catch (e) { say(readable(e instanceof Error ? e.message : 'Revoke failed')); }
            }}>revoke</button>}</p>)}</div>}
      <div><b className="text-sm">Access log</b>
        {log.data?.length
          ? log.data.map(a => <p key={a.id} className="text-sm">{a.actor} · {a.action} · {when(a.created_at)}</p>)
          : <p className="text-sm text-sky2-200">No accesses logged yet.</p>}</div>
    </div></>);
}
