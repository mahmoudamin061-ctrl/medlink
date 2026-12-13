import type { ReactNode } from 'react';

/* Hand-built SVG data visuals. Every number passed in comes from live queries
   or demo state; components render an honest empty state when there is no data.
   Labels carry the meaning, never color alone. */

export type TrendPoint = { at: string; value: number };
export type BarItem = { label: string; value: number; note?: string; tone?: 'navy' | 'sky' | 'green' };
export type TimelineEvent = {
  id: string; kind: 'visit' | 'prescription' | 'request' | 'result';
  title: string; detail: string; at: string;
};

const TONES = { navy: 'var(--navy)', sky: 'var(--sky)', green: 'var(--green)' } as const;
const fmtDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
};

/** Parse a reference_range string like "below 5.7%" or "4.0 - 5.6" into a band. */
export function referenceBand(ref: string | null | undefined): { low: number; high: number; label: string } | null {
  if (!ref) return null;
  const nums = (ref.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  if (!nums.length) return null;
  if (/below|under|</i.test(ref)) return { low: 0, high: nums[0], label: `Reference ${ref}` };
  if (/above|over|>/i.test(ref)) return { low: nums[0], high: nums[0] * 1.6, label: `Reference ${ref}` };
  if (nums.length >= 2) return { low: Math.min(nums[0], nums[1]), high: Math.max(nums[0], nums[1]), label: `Reference ${ref}` };
  return null;
}

export function ChartCard({ title, context, children }: { title: string; context?: string; children: ReactNode }) {
  return <section className="chart-card" aria-label={title}>
    <div className="chart-head">
      <h4 className="font-semibold">{title}</h4>
      {context && <span className="chart-context">{context}</span>}
    </div>
    <div className="chart-body">{children}</div>
  </section>;
}

export function StatStrip({ stats }: { stats: { label: string; value: number | string; note?: string }[] }) {
  return <div className="stat-strip" role="list" aria-label="Overview counts">
    {stats.map(st => <div key={st.label} className="stat-cell" role="listitem">
      <span className="stat-value">{st.value}</span>
      <span className="stat-label">{st.label}</span>
      {st.note && <span className="stat-note">{st.note}</span>}
    </div>)}
  </div>;
}

export function BarChart({ items, unit = '', emptyText }: { items: BarItem[]; unit?: string; emptyText: string }) {
  if (!items.length || items.every(i => i.value === 0))
    return <p className="chart-empty">{emptyText}</p>;
  const max = Math.max(...items.map(i => i.value), 1);
  const summary = items.map(i => `${i.label}: ${i.value}${unit}`).join(', ');
  return <div>
    <div className="bar-list" role="img" aria-label={summary}>
      {items.map(i => <div key={i.label} className="bar-row">
        <span className="bar-label">{i.label}</span>
        <span className="bar-track" aria-hidden="true">
          <span className="bar-fill" style={{
            width: `${Math.max(3, (i.value / max) * 100)}%`,
            background: TONES[i.tone ?? 'sky'],
          }} />
        </span>
        <span className="bar-value">{i.value}{unit}{i.note ? ` ${i.note}` : ''}</span>
      </div>)}
    </div>
    <details className="chart-table">
      <summary>Data table</summary>
      <table>
        <thead><tr><th scope="col">Group</th><th scope="col">Value{unit ? ` (${unit})` : ''}</th></tr></thead>
        <tbody>{items.map(i => <tr key={i.label}><td>{i.label}</td><td>{i.value}</td></tr>)}</tbody>
      </table>
    </details>
  </div>;
}

export function TrendChart({ title, points, unit, band }: {
  title: string; points: TrendPoint[]; unit: string;
  band: { low: number; high: number; label: string } | null;
}) {
  const pts = [...points]
    .filter(p => Number.isFinite(p.value) && !Number.isNaN(new Date(p.at).getTime()))
    .sort((a, b) => +new Date(a.at) - +new Date(b.at));
  if (!pts.length)
    return <p className="chart-empty">No numeric results yet, so there is no trend to draw.
      Delivered results will appear here as points over time.</p>;
  const W = 640, H = 240, L = 52, R = 18, T = 22, B = 38;
  const values = pts.map(p => p.value);
  let lo = Math.min(...values, band?.low ?? Infinity);
  let hi = Math.max(...values, band?.high ?? -Infinity);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.15; lo -= pad; hi += pad;
  const t0 = +new Date(pts[0].at), t1 = +new Date(pts[pts.length - 1].at);
  const x = (at: string) => t0 === t1 ? (L + W - R) / 2
    : L + ((+new Date(at) - t0) / (t1 - t0)) * (W - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const ticks = [lo + pad, (lo + hi) / 2, hi - pad];
  const latest = pts[pts.length - 1];
  const summary = `${title}: ${pts.length} result${pts.length === 1 ? '' : 's'}, ` +
    `latest ${latest.value}${unit} on ${fmtDate(latest.at)}` +
    (band ? `, ${band.label}` : '');
  return <div>
    <p className="trend-latest">Latest: <b>{latest.value}{unit}</b>
      <span> on {fmtDate(latest.at)}{band ? `, ${band.label.toLowerCase()}` : ''}</span></p>
    <p className="chart-legend" aria-hidden="true">
      <span className="legend-line" /> Result line
      {band && <><span className="legend-band" /> {band.label}</>}
      <span className="legend-dot" /> Latest result
    </p>
    <svg className="trend-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary}>
      {band && <>
        <rect x={L} y={y(Math.min(band.high, hi))} width={W - L - R}
          height={Math.max(0, y(Math.max(band.low, lo)) - y(Math.min(band.high, hi)))}
          fill="var(--green)" opacity="0.14" />
        <text x={W - R - 4} y={y(Math.min(band.high, hi)) + 14} textAnchor="end"
          className="svg-note">{band.label}</text>
      </>}
      {ticks.map((t, i) => <g key={i}>
        <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--line)" strokeWidth="1" />
        <text x={L - 8} y={y(t) + 4} textAnchor="end" className="svg-axis">{t.toFixed(1)}</text>
      </g>)}
      <text x={L - 8} y={T - 8} textAnchor="end" className="svg-axis">{unit || 'value'}</text>
      {pts.length > 1 && <polyline fill="none" stroke="var(--sky)" strokeWidth="2.5"
        points={pts.map(p => `${x(p.at)},${y(p.value)}`).join(' ')} />}
      {pts.map((p, i) => <g key={i}>
        <circle cx={x(p.at)} cy={y(p.value)} r={i === pts.length - 1 ? 6 : 4.5}
          fill={i === pts.length - 1 ? 'var(--navy)' : 'var(--paper)'}
          stroke="var(--navy)" strokeWidth="2" />
        <text x={x(p.at)} y={y(p.value) - 11} textAnchor="middle" className="svg-value">
          {p.value}{unit}</text>
      </g>)}
      <text x={L} y={H - 12} className="svg-axis">{fmtDate(pts[0].at)}</text>
      {pts.length > 1 && <text x={W - R} y={H - 12} textAnchor="end" className="svg-axis">
        {fmtDate(latest.at)}</text>}
    </svg>
    {pts.length === 1 && <p className="chart-empty">One result so far. The line appears
      when a second result for this test is delivered.</p>}
    <details className="chart-table">
      <summary>Data table</summary>
      <table>
        <thead><tr><th scope="col">Date</th><th scope="col">Value{unit ? ` (${unit})` : ''}</th></tr></thead>
        <tbody>{pts.map((p, i) => <tr key={i}><td>{fmtDate(p.at)}</td><td>{p.value}</td></tr>)}</tbody>
      </table>
    </details>
  </div>;
}

const KIND_LABEL: Record<TimelineEvent['kind'], string> = {
  visit: 'Visit', prescription: 'Prescription', request: 'Lab request', result: 'Lab result',
};

/** Vertical record diagram: visit, prescription, lab request, result in time order. */
export function TimelineDiagram({ events, emptyText }: { events: TimelineEvent[]; emptyText: string }) {
  const ev = [...events]
    .filter(e => !Number.isNaN(new Date(e.at).getTime()))
    .sort((a, b) => +new Date(b.at) - +new Date(a.at));
  if (!ev.length) return <p className="chart-empty">{emptyText}</p>;
  return <ol className="record-timeline"
    aria-label={`Record timeline, ${ev.length} event${ev.length === 1 ? '' : 's'}, newest first`}>
    {ev.map(e => <li key={e.id} className={`timeline-step kind-${e.kind}`}>
      <span className="timeline-dot" aria-hidden="true" />
      <div className="timeline-card">
        <p className="timeline-top"><b>{e.title}</b>
          <span className="timeline-kind">{KIND_LABEL[e.kind]}</span></p>
        <p className="timeline-detail">{e.detail}</p>
        <p className="timeline-when">{fmtDate(e.at)}</p>
      </div>
    </li>)}
  </ol>;
}

/** The connected loop, drawn as shapes: doctor signs, lab delivers, patient
    record, QR share back to the next doctor. Used on login, not a stock image. */
export function LoopDiagram() {
  const steps = [
    { x: 20, title: 'Doctor signs', sub: 'visit and lab request' },
    { x: 185, title: 'Lab delivers', sub: 'result to the record' },
    { x: 350, title: 'Patient record', sub: 'one connected history' },
    { x: 515, title: 'QR share', sub: 'patient controls access' },
  ];
  return <figure className="loop-diagram">
    <svg viewBox="0 0 680 150" role="img"
      aria-label="How MedLink works: the doctor signs a visit and lab request, the lab delivers the result into the patient record, and the patient shares it by QR with expiry and an access log.">
      {steps.map((st, i) => <g key={st.title}>
        <rect x={st.x} y={28} width={145} height={64} rx={12}
          fill={i === 2 ? 'var(--navy)' : 'var(--mist)'} stroke="var(--line)" />
        <circle cx={st.x + 22} cy={50} r={11} fill="var(--paper)" stroke="var(--green)" strokeWidth="2" />
        <text x={st.x + 22} y={55} textAnchor="middle" className="svg-step-num">{i + 1}</text>
        <text x={st.x + 40} y={55} className={i === 2 ? 'svg-step-title on-dark' : 'svg-step-title'}>{st.title}</text>
        <text x={st.x + 16} y={78} className={i === 2 ? 'svg-step-sub on-dark' : 'svg-step-sub'}>{st.sub}</text>
        {i < steps.length - 1 && <g stroke="var(--sky)" strokeWidth="2.5" fill="none">
          <line x1={st.x + 145} y1={60} x2={st.x + 165} y2={60} />
          <polyline points={`${st.x + 158},53 ${st.x + 166},60 ${st.x + 158},67`} />
        </g>}
      </g>)}
      <path d="M 587 92 L 587 122 L 92 122 L 92 96" fill="none"
        stroke="var(--green)" strokeWidth="2" strokeDasharray="5 4" />
      <polyline points="85,103 92,94 99,103" fill="none" stroke="var(--green)" strokeWidth="2" />
      <text x={340} y={140} textAnchor="middle" className="svg-note">
        Shared back to the next doctor, with consent</text>
    </svg>
    <figcaption className="chart-empty">Nothing is sent unsigned. The patient owns the record
      and controls sharing.</figcaption>
  </figure>;
}

/** Human queue age from a created_at timestamp, for lab pending rows. */
export function ageLabel(iso: string, now = Date.now()): string {
  const mins = Math.max(0, Math.round((now - +new Date(iso)) / 60000));
  if (mins < 60) return `${mins} min in queue`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 48) return `${hrs} h ${mins % 60} min in queue`;
  return `${Math.floor(hrs / 24)} days in queue`;
}
