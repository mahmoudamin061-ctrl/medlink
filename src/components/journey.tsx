// Login journey, wordless pass: no letters or numbers inside the scenes.
// One connected story in MedLink identity: white and deep navy, sky,
// logo-green chain links. Cute but clinical: rounded shapes, soft mist
// discs, one focal object per step, a green link badge carries the order.
// Step titles and copy live outside the SVG in App.tsx.
import type { ReactNode } from 'react';

const S = 3.5;

function Frame({ label, children }: { label: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 320 200" role="img" aria-label={label} className="journey-diagram">
      <circle cx="160" cy="100" r="84" className="jd-mist" />
      <circle cx="52" cy="42" r="7" className="jd-baby-soft" />
      <circle cx="272" cy="52" r="5" className="jd-baby-soft" />
      <circle cx="262" cy="162" r="8" className="jd-baby-soft" />
      {children}
    </svg>
  );
}

function CheckBadge({ cx, cy, r = 17 }: { cx: number; cy: number; r?: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} className="jd-green" />
      <circle cx={cx} cy={cy} r={r} fill="none" className="jd-stroke-paper" strokeWidth="3" />
      <path d={`M${cx - r * .45} ${cy + r * .02} l${r * .34} ${r * .36} l${r * .58} ${-r * .66}`}
        fill="none" className="jd-stroke-paper" strokeWidth="4"
        strokeLinecap="round" strokeLinejoin="round" />
    </g>
  );
}

export function SignDiagram() {
  return (
    <Frame label="Diagram: a prescription sheet signed with a pen and stamped with a green check">
      <g transform="rotate(-4 150 100)">
        <rect x="92" y="26" width="116" height="148" rx="14" className="jd-paper jd-stroke-line" strokeWidth={S} />
        <rect x="92" y="26" width="116" height="30" rx="14" className="jd-navy" />
        <circle cx="116" cy="41" r="7" fill="none" className="jd-stroke-baby" strokeWidth="3" />
        <circle cx="130" cy="41" r="7" fill="none" className="jd-stroke-green-bright" strokeWidth="3" />
        <g transform="rotate(-24 150 82)">
          <rect x="118" y="74" width="64" height="17" rx="8.5" className="jd-sky-soft jd-stroke-sky" strokeWidth="3" />
          <path d="M150 74 v17" className="jd-stroke-sky" strokeWidth="3" />
        </g>
        <line x1="112" y1="112" x2="188" y2="112" className="jd-stroke-line" strokeWidth="5" strokeLinecap="round" />
        <line x1="112" y1="128" x2="168" y2="128" className="jd-stroke-line" strokeWidth="5" strokeLinecap="round" />
        <path d="M112 156 q9 -15 17 0 q8 13 15 -2 q7 -11 13 0" fill="none"
          className="jd-stroke-navy" strokeWidth={S} strokeLinecap="round" />
      </g>
      <g transform="rotate(28 226 128)">
        <rect x="218" y="72" width="15" height="78" rx="7.5" className="jd-sky" />
        <path d="M218 140 l7.5 20 l7.5 -20 z" className="jd-navy" />
        <rect x="218" y="72" width="15" height="16" rx="7.5" className="jd-navy" />
      </g>
      <CheckBadge cx={214} cy={158} r={19} />
    </Frame>
  );
}

export function LabDiagram() {
  return (
    <Frame label="Diagram: a lab flask sending a result card with a trend and a green check">
      <path d="M74 30 h44 M84 30 v40 l-30 78 a14 14 0 0 0 13 19 h58 a14 14 0 0 0 13 -19 l-30 -78 V30"
        fill="none" className="jd-stroke-navy" strokeWidth={S} strokeLinejoin="round" strokeLinecap="round" />
      <path d="M66 116 h60 l12 32 a14 14 0 0 1 -13 19 H67 a14 14 0 0 1 -13 -19 z" className="jd-sky-soft" />
      <circle cx="84" cy="140" r="6" className="jd-sky" />
      <circle cx="104" cy="152" r="4.5" className="jd-sky" />
      <circle cx="94" cy="128" r="3.5" className="jd-baby" />
      <g className="jd-green">
        <circle cx="158" cy="100" r="4" />
        <circle cx="176" cy="100" r="4" />
      </g>
      <path d="M190 88 l14 12 l-14 12" fill="none" className="jd-stroke-green"
        strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="214" y="44" width="82" height="112" rx="14" className="jd-paper jd-stroke-line" strokeWidth={S} />
      <rect x="228" y="108" width="54" height="30" rx="6" className="jd-green-soft" />
      <polyline points="230,72 246,86 260,78 280,112" fill="none"
        className="jd-stroke-sky" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="230" cy="72" r="5" className="jd-navy" />
      <circle cx="246" cy="86" r="5" className="jd-navy" />
      <circle cx="260" cy="78" r="5" className="jd-navy" />
      <circle cx="280" cy="112" r="6.5" className="jd-green" />
      <CheckBadge cx={288} cy={152} r={16} />
    </Frame>
  );
}

export function RecordDiagram() {
  return (
    <Frame label="Diagram: a patient record folder with linked timeline nodes and a results trend">
      <path d="M70 52 a12 12 0 0 1 12 -12 h34 l14 16 h108 a12 12 0 0 1 12 12 v88 a12 12 0 0 1 -12 12 H82 a12 12 0 0 1 -12 -12 z"
        className="jd-paper jd-stroke-line" strokeWidth={S} strokeLinejoin="round" />
      <path d="M70 72 h180 v84 a12 12 0 0 1 -12 12 H82 a12 12 0 0 1 -12 -12 z" className="jd-mist-2" />
      <line x1="104" y1="92" x2="104" y2="146" className="jd-stroke-baby" strokeWidth="4" strokeLinecap="round" />
      <circle cx="104" cy="92" r="12" className="jd-paper jd-stroke-navy" strokeWidth={S} />
      <circle cx="104" cy="119" r="12" className="jd-paper jd-stroke-sky" strokeWidth={S} />
      <circle cx="104" cy="146" r="12" className="jd-green" />
      <line x1="128" y1="92" x2="168" y2="92" className="jd-stroke-line" strokeWidth="6" strokeLinecap="round" />
      <line x1="128" y1="119" x2="182" y2="119" className="jd-stroke-line" strokeWidth="6" strokeLinecap="round" />
      <line x1="128" y1="146" x2="158" y2="146" className="jd-stroke-line" strokeWidth="6" strokeLinecap="round" />
      <rect x="196" y="88" width="42" height="58" rx="9" className="jd-paper jd-stroke-line" strokeWidth="3" />
      <rect x="203" y="122" width="28" height="16" rx="4" className="jd-green-soft" />
      <polyline points="204,104 214,112 222,106 231,124" fill="none"
        className="jd-stroke-sky" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="231" cy="124" r="4.5" className="jd-green" />
      <g fill="none" strokeWidth="4">
        <circle cx="238" cy="52" r="11" className="jd-stroke-baby" />
        <circle cx="254" cy="52" r="11" className="jd-stroke-green" />
      </g>
    </Frame>
  );
}

export function ShareDiagram({ qr }: { qr?: string }) {
  return (
    <Frame label="Diagram: a phone with a share QR code, a clock for expiry, and a shield for control">
      <rect x="104" y="18" width="92" height="164" rx="18" className="jd-navy" />
      <rect x="114" y="36" width="72" height="116" rx="9" className="jd-paper" />
      {qr
        ? <image href={qr} x="121" y="43" width="58" height="58" />
        : <g className="jd-navy">
            <rect x="123" y="45" width="18" height="18" rx="3" />
            <rect x="159" y="45" width="18" height="18" rx="3" />
            <rect x="123" y="81" width="18" height="18" rx="3" />
            <rect x="150" y="72" width="11" height="11" rx="2" />
            <rect x="165" y="88" width="12" height="12" rx="2" />
          </g>}
      <g fill="none" strokeWidth="4">
        <circle cx="140" cy="128" r="10" className="jd-stroke-baby" />
        <circle cx="155" cy="128" r="10" className="jd-stroke-green" />
      </g>
      <circle cx="150" cy="166" r="5" className="jd-baby" />
      <circle cx="232" cy="66" r="27" className="jd-paper jd-stroke-sky" strokeWidth={S} />
      <path d="M232 50 v16 l12 8" fill="none" className="jd-stroke-sky"
        strokeWidth={S} strokeLinecap="round" strokeLinejoin="round" />
      <path d="M232 108 l26 10 v22 c0 20 -11 32 -26 40 c-15 -8 -26 -20 -26 -40 v-22 z"
        className="jd-paper jd-stroke-green" strokeWidth={S} strokeLinejoin="round" />
      <path d="M220 144 l9 9 l17 -19" fill="none" className="jd-stroke-green"
        strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <g>
        <circle cx="82" cy="148" r="17" className="jd-paper jd-stroke-danger" strokeWidth={S} />
        <path d="M71 137 l22 22" className="jd-stroke-danger" strokeWidth={S} strokeLinecap="round" />
      </g>
    </Frame>
  );
}
