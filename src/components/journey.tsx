// Login journey diagrams, v2: one 320x200 scene per step, one visual language.
// Layered cards with soft shadows, the same icon set, and small motion cues
// (stamp lands, trend line draws, QR scans, access log pulses). Motion is
// CSS-only and switched off by prefers-reduced-motion (see index.css).
// Colors come from the design tokens through the jd-* classes.
import type { ReactNode } from 'react';

const S = 2.2; // shared stroke weight so the four scenes read as one set
const W = 320;
const H = 200;

function Frame({ label, children }: { id?: string; label: string; children: ReactNode }) {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="journey-diagram">
      <rect width={W} height={H} rx="16" className="jd-mist" />
      <circle cx="292" cy="22" r="44" className="jd-baby-soft" />
      <circle cx="24" cy="188" r="34" className="jd-baby-soft" />
      {children}
    </svg>
  );
}

/** White card with a flat offset shadow (portable, no SVG filters). */
function Card({ x, y, w, h, r = 10, stroke = 'jd-stroke-line' }:
  { x: number; y: number; w: number; h: number; r?: number; stroke?: string }) {
  return (<>
    <rect x={x} y={y + 4} width={w} height={h} rx={r} className="jd-shadow" />
    <rect x={x} y={y} width={w} height={h} rx={r} className={`jd-paper ${stroke}`} strokeWidth={S} />
  </>);
}

function Check({ cx, cy, r = 7, tone = 'jd-green' }: { cx: number; cy: number; r?: number; tone?: string }) {
  const k = r / 7;
  return (<g>
    <circle cx={cx} cy={cy} r={r} className={tone} />
    <path d={`M${cx - 3.2 * k} ${cy + 0.2 * k} l${2.6 * k} ${2.6 * k} l${4.4 * k} ${-5 * k}`} fill="none"
      className="jd-stroke-paper" strokeWidth={1.7 * k + 0.5} strokeLinecap="round" strokeLinejoin="round" />
  </g>);
}

function Chevron({ x, y }: { x: number; y: number }) {
  return <path d={`M${x} ${y - 4} l4 4 l-4 4`} fill="none" className="jd-stroke-sky" strokeWidth="2"
    strokeLinecap="round" strokeLinejoin="round" />;
}

/* 1. Consent -> AI draft -> doctor signs ------------------------------- */
export function SignDiagram() {
  return (
    <Frame id="jd-sign"
      label="Diagram: with consent, AI drafts a prescription sheet, the doctor edits it and signs, and it is stamped signed">
      {/* progress: consent -> AI draft -> signed */}
      <rect x="14" y="14" width="88" height="26" rx="13" className="jd-paper jd-stroke-green" strokeWidth="1.8" />
      <Check cx={30} cy={27} />
      <text x="42" y="31" fontSize="11.5" fontWeight="700" className="jd-ink">Consent</text>
      <path d="M104 27 h8" className="jd-stroke-line" strokeWidth={S} strokeLinecap="round" />
      <Chevron x={111} y={27} />
      <rect x="118" y="14" width="84" height="26" rx="13" className="jd-sky" />
      <path d="M131 24 v6 M136 21 v12 M141 25 v4" className="jd-stroke-paper" strokeWidth="2.2" strokeLinecap="round" />
      <text x="149" y="31" fontSize="11.5" fontWeight="700" className="jd-white">AI draft</text>
      <path d="M204 27 h8" className="jd-stroke-line" strokeWidth={S} strokeLinecap="round" />
      <Chevron x={211} y={27} />
      <rect x="220" y="14" width="86" height="26" rx="13" className="jd-green" />
      <circle cx="236" cy="27" r="7" className="jd-paper" />
      <path d="M232.8 27.2 l2.6 2.6 l4.4 -5" fill="none" className="jd-stroke-green" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <text x="248" y="31" fontSize="11.5" fontWeight="700" className="jd-white">Signed</text>

      {/* prescription sheet */}
      <Card x={40} y={52} w={168} h={136} stroke="jd-stroke-navy" />
      <path d="M40 62 a10 10 0 0 1 10 -10 h148 a10 10 0 0 1 10 10 v14 h-168 z" className="jd-navy" />
      <text x="52" y="69" fontSize="13" fontWeight="800" className="jd-white">Rx</text>
      <text x="76" y="69" fontSize="10.5" className="jd-baby-text">Sample Clinic</text>
      <text x="52" y="90" fontSize="10" className="jd-muted-text">Patient: Sara A.</text>
      {/* medicine row 1 */}
      <rect x="52" y="98" width="26" height="12" rx="6" className="jd-baby jd-stroke-sky" strokeWidth="2" />
      <path d="M65 98 v12" className="jd-stroke-sky" strokeWidth="2" />
      <text x="86" y="106" fontSize="10.5" fontWeight="700" className="jd-ink">Metformin 1000 mg</text>
      <text x="86" y="118" fontSize="9.5" className="jd-muted-text">Twice daily</text>
      {/* medicine row 2 */}
      <rect x="52" y="122" width="26" height="12" rx="6" className="jd-green-soft jd-stroke-green" strokeWidth="2" />
      <path d="M65 122 v12" className="jd-stroke-green" strokeWidth="2" />
      <path d="M86 125 h62 M86 132 h40" className="jd-stroke-line" strokeWidth={S} strokeLinecap="round" />
      {/* allergy flag */}
      <rect x="52" y="140" width="134" height="20" rx="10" className="jd-danger-soft" />
      <rect x="52" y="140" width="134" height="20" rx="10" fill="none" className="jd-stroke-danger" strokeWidth="1.5" />
      <circle cx="64" cy="150" r="5" fill="none" className="jd-stroke-danger" strokeWidth="1.8" />
      <path d="M60.5 146.5 l7 7" className="jd-stroke-danger" strokeWidth="1.8" strokeLinecap="round" />
      <text x="75" y="153.5" fontSize="10" fontWeight="700" className="jd-danger-text">Allergy: Penicillin</text>
      {/* signature */}
      <path className="jd-draw jd-stroke-navy" pathLength={1} fill="none" strokeWidth={S} strokeLinecap="round" strokeLinejoin="round"
        d="M54 178 q6 -12 11 -3 q4 6 9 -4 q4 -8 8 0 q3 5 9 1 q5 -4 9 2" />
      <path d="M52 182 h100" className="jd-stroke-line" strokeWidth="1.6" strokeDasharray="3 4" strokeLinecap="round" />

      {/* stamp */}
      <g transform="translate(262 98) rotate(-12)">
        <g className="jd-pop">
          <circle r="26" className="jd-paper jd-stroke-green" strokeWidth={S} />
          <circle r="20" fill="none" className="jd-stroke-green" strokeWidth="1.4" />
          <text y="-1" textAnchor="middle" fontSize="10" fontWeight="800" className="jd-green-text">SIGNED</text>
          <text y="11" textAnchor="middle" fontSize="8.5" fontWeight="600" className="jd-green-text">by doctor</text>
        </g>
      </g>
      {/* pen */}
      <g transform="translate(222 182) rotate(34)">
        <rect x="-6" y="-58" width="12" height="44" rx="6" className="jd-navy" />
        <rect x="-6" y="-58" width="12" height="12" rx="6" className="jd-sky" />
        <path d="M-6 -16 h12 l-6 16 z" className="jd-baby jd-stroke-navy" strokeWidth="1.8" strokeLinejoin="round" />
      </g>
    </Frame>
  );
}

/* 2. Lab delivers a result, live ---------------------------------------- */
export function LabDiagram() {
  return (
    <Frame id="jd-lab"
      label="Diagram: a lab flask sends a result live to a card showing HbA1c 8.1 percent, flagged high against a reference below 5.7 percent, issued by Sample Lab at 10:24">
      {/* test tube */}
      <g transform="translate(112 32) rotate(16)">
        <path d="M-9 0 h18 M-6 0 v40 a6 6 0 0 0 12 0 v-40" fill="none" className="jd-stroke-navy"
          strokeWidth={S} strokeLinecap="round" strokeLinejoin="round" />
        <path d="M-6 20 h12 v20 a6 6 0 0 1 -12 0 z" className="jd-green-soft" />
      </g>
      {/* flask */}
      <path d="M46 44 h28 M52 44 v36 L26 138 a9 9 0 0 0 8 13 h52 a9 9 0 0 0 8 -13 L68 80 v-36"
        fill="none" className="jd-stroke-navy" strokeWidth={S} strokeLinejoin="round" strokeLinecap="round" />
      <path d="M33 122 h54 L94 138 a9 9 0 0 1 -8 13 h-52 a9 9 0 0 1 -8 -13 z" className="jd-sky-soft" />
      <path d="M33 122 h54" className="jd-stroke-sky" strokeWidth="2" strokeLinecap="round" />
      <circle cx="50" cy="138" r="3.6" className="jd-sky" />
      <circle cx="68" cy="132" r="2.6" className="jd-sky" />
      <circle cx="60" cy="143" r="2" className="jd-paper" />
      <path d="M52 62 h7 M52 70 h5" className="jd-stroke-line" strokeWidth="2" strokeLinecap="round" />

      {/* live delivery */}
      <path d="M100 124 h40" className="jd-stroke-green" strokeWidth={S} strokeLinecap="round" strokeDasharray="1 6" />
      <path d="M134 117 l8 7 l-8 7" fill="none" className="jd-stroke-green" strokeWidth={S} strokeLinecap="round" strokeLinejoin="round" />
      <rect x="98" y="94" width="46" height="20" rx="10" className="jd-paper jd-stroke-green" strokeWidth="1.6" />
      <circle cx="110" cy="104" r="3.6" className="jd-green jd-pulse" />
      <text x="118" y="108" fontSize="10.5" fontWeight="700" className="jd-green-text">Live</text>

      {/* result card */}
      <Card x={150} y={22} w={162} h={160} r={12} stroke="jd-stroke-navy" />
      <text x="164" y="46" fontSize="12" fontWeight="700" className="jd-muted-text">HbA1c</text>
      <rect x="234" y="32" width="64" height="20" rx="10" className="jd-danger-soft" />
      <rect x="234" y="32" width="64" height="20" rx="10" fill="none" className="jd-stroke-danger" strokeWidth="1.5" />
      <path d="M245 46 v-8 M241.5 41.5 l3.5 -3.5 l3.5 3.5" fill="none" className="jd-stroke-danger" strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round" />
      <text x="255" y="46" fontSize="10.5" fontWeight="700" className="jd-danger-text">High</text>
      <text x="164" y="88" fontSize="36" fontWeight="800" className="jd-navy-text">8.1<tspan fontSize="20" dx="2" className="jd-muted-text">%</tspan></text>
      {/* gauge: reference zone and where this result sits */}
      <rect x="164" y="100" width="134" height="10" rx="5" className="jd-mist" />
      <rect x="164" y="100" width="38" height="10" rx="5" className="jd-green-soft" />
      <path d="M202 97 v16" className="jd-stroke-green" strokeWidth="1.8" strokeDasharray="2 2.5" />
      <circle cx="256" cy="105" r="8" className="jd-navy jd-stroke-paper" strokeWidth="2.5" />
      <text x="164" y="127" fontSize="10" className="jd-muted-text">Reference: below 5.7%</text>
      <path d="M158 140 h148" className="jd-stroke-line" strokeWidth="1.6" />
      <Check cx={172} cy={158} />
      <text x="186" y="155" fontSize="9.5" className="jd-muted-text">Issued by</text>
      <text x="186" y="169" fontSize="10.5" fontWeight="700" className="jd-ink">Sample Lab · 10:24</text>
    </Frame>
  );
}

/* 3. It lands in one timeline, with a trend ----------------------------- */
export function RecordDiagram() {
  const rows = [
    { y: 50, title: 'Visit', sub: 'signed note' },
    { y: 98, title: 'Prescription', sub: 'Metformin 1000 mg' },
    { y: 146, title: 'Result', sub: 'HbA1c 8.1%' },
  ];
  const pts: Array<[number, number]> = [[200, 82], [225, 90], [250, 100], [275, 106]];
  return (
    <Frame id="jd-record"
      label="Diagram: a patient record timeline with a visit, a prescription and a result, beside an HbA1c trend line falling toward its reference range">
      <Card x={12} y={12} w={296} h={176} r={14} />
      <path d="M38 50 V146" className="jd-stroke-line" strokeWidth={S} strokeLinecap="round" />
      {rows.map(r => (
        <rect key={r.y} x="58" y={r.y - 19} width="114" height="38" rx="9" className="jd-mist-2 jd-stroke-line" strokeWidth="1.6" />
      ))}
      {/* visit */}
      <circle cx="38" cy="50" r="13" className="jd-navy jd-stroke-paper" strokeWidth="3" />
      <path d="M38 44 v12 M32 50 h12" className="jd-stroke-paper" strokeWidth={S} strokeLinecap="round" />
      {/* prescription */}
      <circle cx="38" cy="98" r="13" className="jd-sky jd-stroke-paper" strokeWidth="3" />
      <text x="38" y="102.5" textAnchor="middle" fontSize="11" fontWeight="800" className="jd-white">Rx</text>
      {/* result */}
      <circle cx="38" cy="146" r="13" className="jd-green jd-stroke-paper" strokeWidth="3" />
      <path d="M31 146 h4 l2.2 -5 l3.2 9 l2.2 -4 h4" fill="none" className="jd-stroke-paper" strokeWidth="2.2"
        strokeLinecap="round" strokeLinejoin="round" />
      {rows.map(r => (<g key={r.title}>
        <text x="70" y={r.y - 2} fontSize="12" fontWeight="700" className="jd-ink">{r.title}</text>
        <text x="70" y={r.y + 12} fontSize="9.5" className="jd-muted-text">{r.sub}</text>
      </g>))}

      {/* trend panel */}
      <rect x="178" y="28" width="118" height="144" rx="10" className="jd-mist-2 jd-stroke-line" strokeWidth="1.8" />
      <text x="190" y="48" fontSize="11" fontWeight="700" className="jd-ink">HbA1c trend</text>
      <text x="190" y="61" fontSize="9.5" className="jd-muted-text">last 4 results</text>
      <path d="M190 80 h94 M190 100 h94" className="jd-stroke-line" strokeWidth="1.2" strokeDasharray="2 4" />
      <rect x="190" y="124" width="94" height="22" rx="4" className="jd-green-soft" />
      <text x="195" y="139" fontSize="9" fontWeight="700" className="jd-green-text">Reference range</text>
      <polyline className="jd-draw jd-stroke-sky" pathLength={1} fill="none" strokeWidth={S + 0.4}
        strokeLinecap="round" strokeLinejoin="round" points={pts.map(p => p.join(',')).join(' ')} />
      {pts.slice(0, -1).map(([x, y]) => (
        <circle key={x} cx={x} cy={y} r="4" className="jd-paper jd-stroke-sky" strokeWidth="2.2" />
      ))}
      <circle cx="275" cy="106" r="5.5" className="jd-green jd-stroke-paper" strokeWidth="2" />
      <text x="275" y="95" textAnchor="middle" fontSize="10.5" fontWeight="800" className="jd-sky-text">8.1</text>
      {['Jan', 'Apr', 'Jul', 'Oct'].map((m, i) => (
        <text key={m} x={200 + i * 25} y="162" textAnchor="middle" fontSize="9.5" className="jd-muted-text">{m}</text>
      ))}
    </Frame>
  );
}

/* 4. Share by QR: expiry, access log, revoke ---------------------------- */
export function ShareDiagram({ qr }: { qr: string }) {
  const log = [
    { y: 66, tone: 'jd-navy', who: 'You shared', t: '10:20' },
    { y: 88, tone: 'jd-green', who: 'Lab result', t: '10:24' },
    { y: 110, tone: 'jd-sky', who: 'Doctor viewed', t: '10:31' },
  ];
  return (
    <Frame id="jd-share"
      label="Diagram: a phone showing a QR code with a 24 hour expiry, an access log of who shared, added and viewed the record, and a revoke access button">
      {/* phone */}
      <rect x="20" y="16" width="96" height="176" rx="18" className="jd-shadow" />
      <rect x="20" y="12" width="96" height="176" rx="18" className="jd-navy" />
      <rect x="27" y="24" width="82" height="152" rx="11" className="jd-paper" />
      <path d="M54 18.5 h28" className="jd-stroke-baby" strokeWidth={S} strokeLinecap="round" />
      {qr
        ? <image href={qr} x="41" y="36" width="54" height="54" />
        : <g className="jd-navy">
            <rect x="43" y="38" width="14" height="14" /><rect x="79" y="38" width="14" height="14" />
            <rect x="43" y="74" width="14" height="14" /><rect x="65" y="60" width="8" height="8" />
            <rect x="79" y="76" width="10" height="10" /><rect x="63" y="78" width="7" height="7" />
          </g>}
      <path d="M38 45 v-12 h12 M98 45 v-12 h-12 M38 81 v12 h12 M98 81 v12 h-12" fill="none"
        className="jd-stroke-green" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="41" y="36" width="54" height="2.5" rx="1.25" className="jd-green jd-scan" />
      <text x="68" y="112" textAnchor="middle" fontSize="11" fontWeight="700" className="jd-ink">Share record</text>
      <rect x="42" y="120" width="52" height="20" rx="10" className="jd-mist" />
      <circle cx="54" cy="130" r="5" fill="none" className="jd-stroke-sky" strokeWidth="1.9" />
      <path d="M54 127.2 v3 l2 1.4" fill="none" className="jd-stroke-sky" strokeWidth="1.9" strokeLinecap="round" />
      <text x="63" y="134" fontSize="10.5" fontWeight="700" className="jd-sky-text">24h</text>
      <text x="68" y="158" textAnchor="middle" fontSize="9.5" className="jd-muted-text">Auto-expires</text>

      {/* signal */}
      <g className="jd-waves" fill="none" strokeLinecap="round" strokeWidth={S}>
        <path className="jd-stroke-sky jd-w1" d="M124 84 q8 10 0 20" />
        <path className="jd-stroke-sky jd-w2" d="M132 76 q13 18 0 36" />
        <path className="jd-stroke-sky jd-w3" d="M140 68 q18 26 0 52" />
      </g>

      {/* access log */}
      <Card x={160} y={22} w={148} h={112} r={12} stroke="jd-stroke-navy" />
      <text x="174" y="44" fontSize="12" fontWeight="800" className="jd-navy-text">Access log</text>
      <text x="296" y="44" textAnchor="end" fontSize="9.5" className="jd-muted-text">3 events</text>
      {log.map((r, i) => (<g key={r.who}>
        {i > 0 && <path d={`M174 ${r.y - 11} h122`} className="jd-stroke-line" strokeWidth="1.2" />}
        <Check cx={180} cy={r.y} r={6} tone={r.tone} />
        <text x="192" y={r.y + 3.5} fontSize="10" className="jd-ink">{r.who}</text>
        <text x="296" y={r.y + 3.5} textAnchor="end" fontSize="9.5" className="jd-muted-text">{r.t}</text>
      </g>))}

      {/* revoke */}
      <rect x="160" y="146" width="148" height="34" rx="17" className="jd-paper" />
      <rect x="160" y="146" width="148" height="34" rx="17" className="jd-danger-soft" />
      <rect x="160" y="146" width="148" height="34" rx="17" fill="none" className="jd-stroke-danger" strokeWidth={S} />
      <circle cx="186" cy="163" r="7" fill="none" className="jd-stroke-danger" strokeWidth="2.1" />
      <path d="M181 158 l10 10" className="jd-stroke-danger" strokeWidth="2.1" strokeLinecap="round" />
      <text x="201" y="167.5" fontSize="12" fontWeight="800" className="jd-danger-text">Revoke access</text>
    </Frame>
  );
}
