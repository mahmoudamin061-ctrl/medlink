// Login journey diagrams, clean pass: one focal object per step, big shapes,
// big text, no chips or decorative clutter. Flat mist ground, Harbour Chain
// tokens (navy, sky, logo green). Motion: none, the shapes carry it.
import type { ReactNode } from 'react';

const S = 3;

function Frame({ label, children }: { label: string; children: ReactNode }) {
  return (
    <svg viewBox="0 0 320 190" role="img" aria-label={label} className="journey-diagram">
      <rect width="320" height="190" rx="14" className="jd-mist" />
      {children}
    </svg>
  );
}

export function SignDiagram() {
  return (
    <Frame label="Diagram: a signed prescription sheet with the doctor signature and a clinic stamp">
      <rect x="100" y="18" width="120" height="154" rx="8" className="jd-paper jd-stroke-line" strokeWidth={S} />
      <text x="116" y="48" fontSize="20" fontWeight="800" className="jd-navy-text">Rx</text>
      <line x1="116" y1="66" x2="204" y2="66" className="jd-stroke-line" strokeWidth={S} strokeLinecap="round" />
      <line x1="116" y1="84" x2="188" y2="84" className="jd-stroke-line" strokeWidth={S} strokeLinecap="round" />
      <line x1="116" y1="102" x2="196" y2="102" className="jd-stroke-line" strokeWidth={S} strokeLinecap="round" />
      <path d="M116 140 q10 -16 18 0 q8 14 16 -2 q7 -12 14 0" fill="none"
        className="jd-stroke-navy" strokeWidth={S} strokeLinecap="round" />
      <line x1="116" y1="152" x2="176" y2="152" className="jd-stroke-line" strokeWidth="2" strokeDasharray="4 4" />
      <g transform="rotate(-12 198 138)">
        <circle cx="198" cy="138" r="24" fill="none" className="jd-stroke-green" strokeWidth={S} />
        <text x="198" y="143" textAnchor="middle" fontSize="11" fontWeight="800" className="jd-green-text">SIGNED</text>
      </g>
    </Frame>
  );
}

export function LabDiagram() {
  return (
    <Frame label="Diagram: a lab flask and a result card showing HbA1c 8.1 percent, issued by the lab">
      <path d="M62 34 h36 M70 34 v34 l-26 66 a10 10 0 0 0 9 14 h54 a10 10 0 0 0 9 -14 l-26 -66 V34"
        fill="none" className="jd-stroke-navy" strokeWidth={S} strokeLinejoin="round" strokeLinecap="round" />
      <path d="M56 112 h48 l12 22 a10 10 0 0 1 -9 14 H53 a10 10 0 0 1 -9 -14 z" className="jd-sky-soft" />
      <circle cx="72" cy="128" r="5" className="jd-sky" />
      <circle cx="90" cy="138" r="4" className="jd-sky" />
      <path d="M132 95 h34 M156 84 l12 11 l-12 11" fill="none"
        className="jd-stroke-green" strokeWidth={S + 1} strokeLinecap="round" strokeLinejoin="round" />
      <rect x="182" y="42" width="112" height="106" rx="10" className="jd-paper jd-stroke-line" strokeWidth={S} />
      <text x="198" y="72" fontSize="15" fontWeight="700" className="jd-muted-text">HbA1c</text>
      <text x="198" y="106" fontSize="30" fontWeight="800" className="jd-navy-text">8.1%</text>
      <circle cx="198" cy="128" r="7" className="jd-green" />
      <path d="M194.5 128.5 l2.6 2.6 l4.6 -5.2" fill="none" className="jd-stroke-paper"
        strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <text x="211" y="133" fontSize="12.5" fontWeight="700" className="jd-green-text">Issued by lab</text>
    </Frame>
  );
}

export function RecordDiagram() {
  return (
    <Frame label="Diagram: a patient record timeline with visit, prescription and result, beside a results trend">
      <line x1="64" y1="36" x2="64" y2="154" className="jd-stroke-line" strokeWidth={S} strokeLinecap="round" />
      <circle cx="64" cy="44" r="11" className="jd-paper jd-stroke-navy" strokeWidth={S} />
      <circle cx="64" cy="95" r="11" className="jd-paper jd-stroke-sky" strokeWidth={S} />
      <circle cx="64" cy="146" r="11" className="jd-green" />
      <text x="88" y="50" fontSize="15" fontWeight="700" className="jd-ink">Visit</text>
      <text x="88" y="101" fontSize="15" fontWeight="700" className="jd-ink">Prescription</text>
      <text x="88" y="152" fontSize="15" fontWeight="700" className="jd-ink">Result</text>
      <rect x="196" y="44" width="96" height="102" rx="10" className="jd-paper jd-stroke-line" strokeWidth={S} />
      <rect x="208" y="96" width="72" height="26" className="jd-green-soft" />
      <polyline points="210,66 232,80 252,74 278,104" fill="none"
        className="jd-stroke-sky" strokeWidth={S + 1} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="278" cy="104" r="6" className="jd-navy" />
      <text x="244" y="136" textAnchor="middle" fontSize="12.5" fontWeight="700" className="jd-muted-text">Trend</text>
    </Frame>
  );
}

export function ShareDiagram({ qr }: { qr?: string }) {
  return (
    <Frame label="Diagram: a phone showing a share QR code that expires in 24 hours and can be revoked">
      <rect x="72" y="16" width="88" height="158" rx="14" className="jd-navy" />
      <rect x="82" y="34" width="68" height="104" rx="6" className="jd-paper" />
      {qr
        ? <image href={qr} x="86" y="38" width="60" height="60" />
        : <g className="jd-navy">
            <rect x="90" y="42" width="16" height="16" /><rect x="126" y="42" width="16" height="16" />
            <rect x="90" y="78" width="16" height="16" /><rect x="114" y="66" width="10" height="10" />
            <rect x="128" y="82" width="12" height="12" />
          </g>}
      <text x="116" y="122" textAnchor="middle" fontSize="13" fontWeight="800" className="jd-navy-text">Share</text>
      <circle cx="116" cy="156" r="5" className="jd-baby" />
      <circle cx="212" cy="66" r="26" className="jd-paper jd-stroke-sky" strokeWidth={S} />
      <path d="M212 52 v14 l10 7" fill="none" className="jd-stroke-sky"
        strokeWidth={S} strokeLinecap="round" strokeLinejoin="round" />
      <text x="212" y="112" textAnchor="middle" fontSize="14" fontWeight="800" className="jd-ink">24h expiry</text>
      <rect x="172" y="128" width="80" height="34" rx="17" className="jd-paper jd-stroke-danger" strokeWidth={S} />
      <text x="212" y="151" textAnchor="middle" fontSize="14" fontWeight="800" className="jd-danger-text">Revoke</text>
    </Frame>
  );
}
