import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import Logo from './components/Logo';
import { DEMO_ACCOUNTS, READY_TRANSCRIPT, READY_DRAFT, type Role } from './lib/demo';
import { supabaseConfigured, signIn } from './lib/supabase';
import { canSendToLab, signVisit, sendLabRequest } from './lib/rules.js';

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
  const [role, setRole] = useState<Role | null>(null);
  const [s, setS] = useState<State>(initial);
  const [toast, setToast] = useState('');
  const say = (m: string) => { setToast(m); setTimeout(() => setToast(''), 3500); };
  if (!role) return <Login onPick={setRole} say={say} toast={toast} />;
  return (
    <div className="min-h-dvh">
      <header className="flex items-center justify-between px-5 py-3 border-b border-sky2-400/20 sticky top-0 bg-navy-900/95">
        <Logo /><div className="flex items-center gap-3 text-sm">
          <span className="text-baby capitalize">{role} account</span>
          <span className="text-xs bg-navy-700 rounded-full px-2 py-1">{supabaseConfigured ? 'Supabase connected' : 'Demo mode · sample data'}</span>
          <button className="btn-ghost" onClick={() => setRole(null)}>Sign out</button>
        </div></header>
      <main className="max-w-5xl mx-auto p-5 space-y-5">
        {role === 'doctor' && <Doctor s={s} setS={setS} say={say} />}
        {role === 'lab' && <Lab s={s} setS={setS} say={say} />}
        {role === 'patient' && <Patient s={s} setS={setS} say={say} />}
        <p className="text-xs text-sky2-200/70">Concept prototype with sample data. No diagnosis or drug recommendations — the AI drafts, the doctor edits and signs. Audio is deleted in the proposed design after transcription. Goal: fewer repeated tests.</p>
      </main>
      {toast && <div className="fixed bottom-5 left-1/2 -translate-x-1/2 bg-sky2-400 text-navy-900 font-semibold rounded-xl px-4 py-2">{toast}</div>}
    </div>);
}

function Login({ onPick, say, toast }: { onPick: (r: Role) => void; say: (m: string) => void; toast: string }) {
  const [email, setEmail] = useState(''); const [password, setPassword] = useState('');
  const realLogin = async () => {
    try { const { error } = await signIn(email, password); if (error) throw error; say('Signed in with Supabase'); }
    catch (e) { say(e instanceof Error ? e.message : 'Login failed'); }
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
