import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import Logo from './components/Logo';
import { DEMO_ACCOUNTS, READY_TRANSCRIPT, READY_DRAFT, type Role } from './lib/demo';
import { supabase, supabaseConfigured, signIn } from './lib/supabase';
import { canSendToLab, signVisit, sendLabRequest } from './lib/rules.js';
import {
  fetchProfile, myDoctorRowId, myPatientRow, doctorPatients, patientTimeline,
  signAndSendVisit, labRequests, deliverResult, subscribeLabRequestsLive,
  createShare, myShares, myAccessLog, readable,
  type Profile, type PatientRow, type LabRequestRow,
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
  const [s, setS] = useState<State>(initial);
  const [toast, setToast] = useState('');
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(''), 4500); };

  // Restore a live Supabase session and route by profile role (no switcher).
  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    const load = async (uid: string | undefined) => {
      if (!uid) { if (alive) { setProfile(null); setChecking(false); } return; }
      try { const p = await fetchProfile(uid); if (alive) setProfile(p); }
      catch (e) { if (alive) say(readable(e instanceof Error ? e.message : 'Profile load failed')); }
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
    setRole(null); setS(initial);
    if (profile && supabase) { await supabase.auth.signOut(); setProfile(null); }
  };

  if (checking) return <div className="min-h-dvh grid place-items-center"><Logo size={44} /></div>;
  if (!role && !profile) return <Login onPick={setRole} say={say} toast={toast} />;
  const liveRole = profile?.role;
  return (
    <div className="min-h-dvh">
      <header className="flex items-center justify-between px-5 py-3 border-b border-sky2-400/20 sticky top-0 bg-navy-900/95">
        <Logo /><div className="flex items-center gap-3 text-sm">
          <span className="text-baby capitalize">{profile ? `${profile.display_name} · ${liveRole}` : `${role} account`}</span>
          <span className="text-xs bg-navy-700 rounded-full px-2 py-1">{profile ? 'Live · sample data' : 'Demo mode · sample data'}</span>
          <button className="btn-ghost" onClick={signOut}>Sign out</button>
        </div></header>
      <main className="max-w-5xl mx-auto p-5 space-y-5">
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
      {toast && <div className="fixed bottom-5 left-1/2 -translate-x-1/2 bg-sky2-400 text-navy-900 font-semibold rounded-xl px-4 py-2">{toast}</div>}
    </div>);
}

function Login({ onPick, say, toast }: { onPick: (r: Role) => void; say: (m: string) => void; toast: string }) {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const realLogin = async () => {
    try { const { error } = await signIn(email.trim(), password); if (error) throw error; say('Signed in — loading your record…'); }
    catch (e) { say(readable(e instanceof Error ? e.message : 'Login failed')); }
  };
  return (<div className="min-h-dvh grid place-items-center p-5"><div className="card max-w-md w-full space-y-4">
    <Logo size={44} /><p className="text-baby">One connected history.</p>
    <h1 className="text-2xl font-bold">Sign in</h1>
    <input className="input" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} />
    <input className="input" type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} />
    <button className="btn w-full" onClick={realLogin} disabled={!supabaseConfigured}>
      {supabaseConfigured ? 'Sign in' : 'Supabase not configured — use demo accounts'}</button>
    <div className="border-t border-sky2-400/20 pt-3 space-y-2">
      <p className="text-sm text-sky2-200">Demo mode (sample data, works offline):</p>
      {DEMO_ACCOUNTS.map(a => <button key={a.role} className="btn-ghost w-full text-left" onClick={() => onPick(a.role)}>{a.label}<span className="block text-xs opacity-70">{a.email}</span></button>)}
    </div>{toast && <p className="text-sm text-baby">{toast}</p>}
  </div></div>);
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
    <div className="card"><h3 className="font-semibold mb-2">Patients (with active consent)</h3>
      <p>Sara Sample <span className="text-xs text-baby">sample data</span></p></div>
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
          <div className="flex gap-2 mt-2">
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
  return (<><h2 className="text-2xl font-bold">Lab queue</h2>
    <div className="card space-y-3"><p><b>{s.request.test}</b> for Sara Sample <span className="text-xs text-baby">sample data · status {s.request.status}</span></p>
      <label className="block text-sm">Result value (%)<input className="input mt-1" value={value} onChange={e => setValue(e.target.value)} /></label>
      <p className="text-sm text-sky2-200">Reference: below 5.7%</p>
      <input type="file" className="text-sm" onChange={e => setFile(e.target.files?.[0]?.name ?? '')} />
      {file && <p className="text-sm">Report: {file}</p>}
      <button className="btn" disabled={!!s.result} onClick={() => {
        setS(p => ({ ...p, result: { value, issuedAt: new Date().toISOString() },
          request: p.request ? { ...p.request, status: 'delivered' } : p.request }));
        say('Result delivered to the patient record.'); }}>
        {s.result ? 'Delivered' : 'Upload & deliver result'}</button></div></>);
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
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    fn().then(d => { if (alive) setData(d); })
      .catch(e => { if (alive) say(readable(e instanceof Error ? e.message : 'Load failed')); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, reload: () => setTick(t => t + 1) };
}
const when = (iso: string) => new Date(iso).toLocaleString();

function Timeline({ patientId, say }: { patientId: string; say: (m: string) => void }) {
  const { data } = useLoad(() => patientTimeline(patientId), say, [patientId]);
  if (!data) return <p className="text-sm text-sky2-200">Loading timeline…</p>;
  const empty = !data.visits.length && !data.results.length;
  return <div className="space-y-2">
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
  const [consent, setConsent] = useState(false);
  const [recording, setRecording] = useState(false); const [secs, setSecs] = useState(0);
  const [transcript, setTranscript] = useState(''); const [note, setNote] = useState('');
  const [meds, setMeds] = useState<Med[]>([]); const [labTest, setLabTest] = useState('HbA1c');
  const [newMed, setNewMed] = useState<Med>({ name: '', dose: '', frequency: '' });
  const [busy, setBusy] = useState(false); const [done, setDone] = useState(false);
  const stream = useRef<MediaStream | null>(null);
  useEffect(() => { if (!recording) return; const t = setInterval(() => setSecs(x => x + 1), 1000); return () => clearInterval(t); }, [recording]);
  const patient = sel ?? patients.data?.[0] ?? null;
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
    setBusy(true);
    try {
      const doctorRowId = await myDoctorRowId(profile.id);
      await signAndSendVisit({ doctorRowId, patientId: patient.id, transcript, note, meds, labTest });
      setDone(true); say('Signed and sent to the lab. Nothing is sent unsigned.');
    } catch (e) { say(readable(e instanceof Error ? e.message : 'Sign failed')); }
    finally { setBusy(false); }
  };
  return (<>
    <h2 className="text-2xl font-bold">Doctor dashboard</h2>
    <div className="card"><h3 className="font-semibold mb-2">Patients (with active consent)</h3>
      {patients.data === null && <p className="text-sm text-sky2-200">Loading…</p>}
      {patients.data?.length === 0 && <p className="text-sm text-sky2-200">
        No consented patients visible. A record appears only with active patient consent.</p>}
      {patients.data?.map(p => <button key={p.id} onClick={() => { setSel(p); setDone(false); }}
        className={`block w-full text-left rounded-xl px-3 py-2 ${patient?.id === p.id ? 'bg-navy-700' : ''}`}>
        {p.full_name} <span className="text-xs text-baby">sample data</span></button>)}
    </div>
    {patient && <div className="card space-y-3"><h3 className="font-semibold">Timeline — {patient.full_name}</h3>
      <Timeline key={String(done)} patientId={patient.id} say={say} /></div>}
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
          <div className="flex gap-2 mt-2">
            <input className="input" placeholder="Medicine" value={newMed.name} onChange={e => setNewMed({ ...newMed, name: e.target.value })} />
            <input className="input" placeholder="Dose" value={newMed.dose} onChange={e => setNewMed({ ...newMed, dose: e.target.value })} />
            <input className="input" placeholder="Frequency" value={newMed.frequency} onChange={e => setNewMed({ ...newMed, frequency: e.target.value })} />
            <button className="btn-ghost" onClick={() => newMed.name && setMeds([...meds, newMed])}>Add</button></div></div>
        <label className="block text-sm">Lab request
          <input className="input mt-1" value={labTest} onChange={e => setLabTest(e.target.value)} /></label>
        <SignaturePad />
        <button className="btn" onClick={sign} disabled={busy || done}>
          {done ? 'Signed — sent to lab' : busy ? 'Signing…' : 'Sign & send'}</button>
        {!done && <p className="text-xs text-baby">Unsigned drafts are never sent.</p>}</>}
    </div>}
  </>);
}

function LiveLab({ profile, say }: { profile: Profile; say: (m: string) => void }) {
  const reqs = useLoad(labRequests, say);
  const [selId, setSelId] = useState<string | null>(null);
  const [value, setValue] = useState('8.1'); const [file, setFile] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => subscribeLabRequestsLive(row => {
    say(`New lab request received live: ${row.test_name}`); reqs.reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);
  const sel: LabRequestRow | null =
    reqs.data?.find(r => r.id === selId) ?? reqs.data?.find(r => r.status !== 'delivered') ?? reqs.data?.[0] ?? null;
  const deliver = async () => {
    if (!sel || !profile.lab_id) { say('This lab account has no lab assigned in its profile.'); return; }
    setBusy(true);
    try {
      const { statusUpdated } = await deliverResult({
        request: sel, labId: profile.lab_id, value, unit: '%',
        referenceRange: 'below 5.7%', reportPath: file || null,
      });
      say(statusUpdated ? 'Result delivered to the patient record.'
        : 'Result delivered. Request status could not flip yet (needs migration 0005).');
      reqs.reload();
    } catch (e) { say(readable(e instanceof Error ? e.message : 'Deliver failed')); }
    finally { setBusy(false); }
  };
  return (<><h2 className="text-2xl font-bold">Lab queue</h2>
    <div className="card space-y-2">
      {reqs.data === null && <p className="text-sm text-sky2-200">Loading…</p>}
      {reqs.data?.length === 0 && <p className="text-sm text-sky2-200">
        No requests yet. Signed requests sent to this lab appear here live.</p>}
      {reqs.data?.map(r => <button key={r.id} onClick={() => setSelId(r.id)}
        className={`block w-full text-left rounded-xl px-3 py-2 ${sel?.id === r.id ? 'bg-navy-700' : ''}`}>
        <b>{r.test_name}</b> for {r.patients?.full_name ?? 'patient (sample data)'}
        <span className="text-xs text-baby"> · {r.status} · {when(r.created_at)}</span></button>)}
    </div>
    {sel && <div className="card space-y-3">
      <p><b>{sel.test_name}</b> <span className="text-xs text-baby">sample data · status {sel.status}</span></p>
      <label className="block text-sm">Result value (%)<input className="input mt-1" value={value}
        onChange={e => setValue(e.target.value)} /></label>
      <p className="text-sm text-sky2-200">Reference: below 5.7%</p>
      <input type="file" className="text-sm" onChange={e => setFile(e.target.files?.[0]?.name ?? '')} />
      {file && <p className="text-sm">Report: {file}</p>}
      <button className="btn" disabled={busy || sel.status === 'delivered'} onClick={deliver}>
        {sel.status === 'delivered' ? 'Delivered' : busy ? 'Delivering…' : 'Upload & deliver result'}</button>
    </div>}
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
    <div className="card text-sm text-sky2-200">Loading your record…</div></>;
  return (<><h2 className="text-2xl font-bold">My record — {me.data.full_name}</h2>
    <div className="card space-y-2"><h3 className="font-semibold">Timeline</h3>
      <Timeline patientId={me.data.id} say={say} /></div>
    <div className="card space-y-3"><h3 className="font-semibold">Share my record</h3>
      <div className="flex gap-2">{[1, 24, 168].map(h =>
        <button key={h} className={hours === h ? 'btn' : 'btn-ghost'} onClick={() => setHours(h)}>
          {h === 168 ? '7 days' : `${h}h`}</button>)}</div>
      <button className="btn" disabled={busy} onClick={makeShare}>{busy ? 'Creating…' : 'Create QR share'}</button>
      {qr && share && <div className="space-y-2"><img src={qr} alt="Share QR code" className="rounded-xl w-44" />
        <p className="text-sm break-all">{location.origin}/share/{share.token}</p>
        <p className="text-xs text-baby">Expires {when(share.expires_at)}</p></div>}
      {!!shares.data?.length && <div><b className="text-sm">My shares</b>
        {shares.data.map(sh => <p key={sh.id} className="text-sm break-all">
          …{sh.token.slice(-6)} · expires {when(sh.expires_at)}{sh.revoked_at ? ' · revoked' : ''}</p>)}</div>}
      <div><b className="text-sm">Access log</b>
        {log.data?.length
          ? log.data.map(a => <p key={a.id} className="text-sm">{a.actor} · {a.action} · {when(a.created_at)}</p>)
          : <p className="text-sm text-sky2-200">No accesses logged yet.</p>}</div>
    </div></>);
}
