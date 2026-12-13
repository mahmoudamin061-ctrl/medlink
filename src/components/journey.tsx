// Login journey diagrams: one crafted SVG per step, no photos.
// Each diagram tells its step: consent and signing, lab issuing a result,
// the record timeline with a trend, and QR sharing with expiry and revoke.
// Palette comes from the design tokens in index.css (navy, sky, logo greens).

const S = 2.6; // shared stroke weight so the four diagrams read as one set

function Backdrop() {
  return (<>
    <rect x="1" y="1" width="238" height="148" rx="12" className="jd-mist" />
    <circle cx="216" cy="18" r="26" className="jd-baby-soft" />
    <circle cx="14" cy="140" r="20" className="jd-baby-soft" />
  </>);
}

export function SignDiagram() {
  return (
    <svg viewBox="0 0 240 150" role="img" className="journey-diagram"
      aria-label="Diagram: a prescription sheet drafted with consent, signed by the doctor, with a clinic stamp">
      <Backdrop />
      {/* consent check */}
      <g>
        <rect x="12" y="12" width="76" height="24" rx="12" className="jd-paper jd-stroke-line" strokeWidth={S} />
        <circle cx="26" cy="24" r="8" className="jd-green" />
        <path d="M22.5 24.5 l2.6 2.6 l4.6 -5.2" fill="none" className="jd-stroke-paper" strokeWidth={S} strokeLinecap="round" strokeLinejoin="round" />
        <text x="39" y="28.5" fontSize="11.5" fontWeight="700" className="jd-ink">Consent</text>
      </g>
      {/* AI draft chip */}
      <g>
        <rect x="160" y="12" width="68" height="24" rx="12" className="jd-sky" />
        <path d="M172 20 v8 M178 17.5 v13 M184 21 v6" className="jd-stroke-paper" strokeWidth={S} strokeLinecap="round" />
        <text x="191" y="28.5" fontSize="11.5" fontWeight="700" className="jd-white">AI draft</text>
      </g>
      {/* prescription sheet */}
      <g transform="rotate(-2 105 92)">
        <rect x="48" y="42" width="114" height="96" rx="8" className="jd-paper jd-stroke-navy" strokeWidth={S} />
        <path d="M48 50 a8 8 0 0 1 8 -8 h98 a8 8 0 0 1 8 8 v10 h-114 z" className="jd-navy" />
        <text x="58" y="56" fontSize="12" fontWeight="800" className="jd-white">Rx</text>
        <text x="80" y="56" fontSize="10.5" className="jd-baby-text">Sample Clinic</text>
        {/* medicine rows: capsule + lines */}
        <g>
          <rect x="58" y="68" width="22" height="10" rx="5" className="jd-baby jd-stroke-sky" strokeWidth="2" />
          <path d="M69 68 v10" className="jd-stroke-sky" strokeWidth="2" />
          <path d="M88 71 h52 M88 77 h34" className="jd-stroke-line" strokeWidth={S} strokeLinecap="round" />
          <rect x="58" y="86" width="22" height="10" rx="5" className="jd-green-soft jd-stroke-green" strokeWidth="2" />
          <path d="M69 86 v10" className="jd-stroke-green" strokeWidth="2" />
          <path d="M88 89 h44 M88 95 h28" className="jd-stroke-line" strokeWidth={S} strokeLinecap="round" />
        </g>
        {/* allergy line */}
        <circle cx="63" cy="108" r="4.5" fill="none" className="jd-stroke-danger" strokeWidth="2" />
        <path d="M60 105 l6 6" className="jd-stroke-danger" strokeWidth="2" strokeLinecap="round" />
        <text x="72" y="112" fontSize="9" fontWeight="600" className="jd-danger-text">Allergy: Penicillin</text>
        {/* signature */}
        <path d="M58 128 q7 -10 12 -2 q4 6 9 -3 q4 -7 8 0 q3 5 9 1" fill="none"
          className="jd-stroke-navy" strokeWidth={S} strokeLinecap="round" />
        <path d="M56 133 h52" className="jd-stroke-line" strokeWidth="1.8" strokeDasharray="3 3" strokeLinecap="round" />
      </g>
      {/* stamp */}
      <g transform="rotate(-10 176 116)">
        <circle cx="176" cy="116" r="21" fill="none" className="jd-stroke-green" strokeWidth={S} />
        <circle cx="176" cy="116" r="15.5" fill="none" className="jd-stroke-green" strokeWidth="1.6" />
        <text x="176" y="114" textAnchor="middle" fontSize="9.5" fontWeight="800" className="jd-green-text">SIGNED</text>
        <text x="176" y="125" textAnchor="middle" fontSize="8" className="jd-green-text">by doctor</text>
      </g>
      {/* pen */}
      <g transform="rotate(38 205 78)">
        <rect x="198" y="42" width="13" height="52" rx="6" className="jd-navy" />
        <rect x="198" y="42" width="13" height="12" rx="6" className="jd-sky" />
        <path d="M198 94 h13 l-6.5 14 z" className="jd-baby jd-stroke-navy" strokeWidth="2" strokeLinejoin="round" />
        <circle cx="204.5" cy="104" r="2" className="jd-navy" />
      </g>
    </svg>
  );
}

export function LabDiagram() {
  return (
    <svg viewBox="0 0 240 150" role="img" className="journey-diagram"
      aria-label="Diagram: a lab flask beside a result card showing HbA1c 8.1 percent, issued by the lab with its upload time">
      <Backdrop />
      {/* flask */}
      <g>
        <path d="M52 34 h22 M57 34 v26 l-20 44 a8 8 0 0 0 7 12 h38 a8 8 0 0 0 7 -12 l-20 -44 v-26"
          fill="none" className="jd-stroke-navy" strokeWidth={S} strokeLinejoin="round" strokeLinecap="round" />
        <path d="M45 88 h36 l8 16 a8 8 0 0 1 -7 12 h-38 a8 8 0 0 1 -7 -12 z" className="jd-sky-soft" />
        <circle cx="56" cy="102" r="3.4" className="jd-sky" />
        <circle cx="68" cy="96" r="2.4" className="jd-sky" />
        <circle cx="63" cy="108" r="2" className="jd-paper" />
        <path d="M55 72 h16" className="jd-stroke-line" strokeWidth="2" strokeLinecap="round" />
      </g>
      {/* test tube */}
      <g transform="rotate(14 104 52)">
        <path d="M96 22 h16 M99 22 v34 a5 5 0 0 0 10 0 v-34" fill="none"
          className="jd-stroke-navy" strokeWidth={S} strokeLinecap="round" />
        <path d="M99 42 h10 v14 a5 5 0 0 1 -10 0 z" className="jd-green-soft" />
      </g>
      {/* arrow to result */}
      <path d="M96 96 h26" className="jd-stroke-green" strokeWidth={S} strokeLinecap="round" />
      <path d="M114 88 l10 8 l-10 8" fill="none" className="jd-stroke-green" strokeWidth={S}
        strokeLinecap="round" strokeLinejoin="round" />
      {/* result card */}
      <g>
        <rect x="130" y="22" width="98" height="116" rx="10" className="jd-paper jd-stroke-navy" strokeWidth={S} />
        <text x="142" y="43" fontSize="12" fontWeight="700" className="jd-muted-text">HbA1c</text>
        <text x="142" y="70" fontSize="25" fontWeight="800" className="jd-navy-text">8.1%</text>
        {/* reference band */}
        <rect x="142" y="80" width="74" height="8" rx="4" className="jd-mist" />
        <rect x="142" y="80" width="34" height="8" rx="4" className="jd-green-soft" />
        <circle cx="202" cy="84" r="5.5" className="jd-sky jd-stroke-paper" strokeWidth="2" />
        <text x="142" y="101" fontSize="9" className="jd-muted-text">Reference: below 5.7%</text>
        <path d="M130 108 h98" className="jd-stroke-line" strokeWidth="1.8" />
        <circle cx="147" cy="117" r="4.5" className="jd-green" />
        <path d="M145 117.2 l1.6 1.6 l2.8 -3.2" fill="none" className="jd-stroke-paper" strokeWidth="1.8"
          strokeLinecap="round" strokeLinejoin="round" />
        <text x="156" y="120.5" fontSize="9.5" className="jd-muted-text">Issued by</text>
        <text x="142" y="133" fontSize="9.5" fontWeight="700" className="jd-ink">Sample Lab, 10:24</text>
      </g>
    </svg>
  );
}

export function RecordDiagram() {
  return (
    <svg viewBox="0 0 240 150" role="img" className="journey-diagram"
      aria-label="Diagram: a patient record timeline with visit, prescription and result, beside a trend line with its reference range">
      <Backdrop />
      {/* record sheet */}
      <rect x="14" y="14" width="212" height="122" rx="10" className="jd-paper jd-stroke-line" strokeWidth={S} />
      {/* timeline spine */}
      <path d="M38 36 v78" className="jd-stroke-line" strokeWidth={S} strokeLinecap="round" />
      {/* visit node */}
      <g>
        <circle cx="38" cy="36" r="11" className="jd-navy" />
        <path d="M38 30.5 v11 M32.5 36 h11" className="jd-stroke-paper" strokeWidth={S} strokeLinecap="round" />
        <text x="56" y="34" fontSize="11.5" fontWeight="700" className="jd-ink">Visit</text>
        <text x="56" y="47" fontSize="9.5" className="jd-muted-text">signed note</text>
      </g>
      {/* prescription node */}
      <g>
        <circle cx="38" cy="75" r="11" className="jd-sky" />
        <text x="38" y="79.5" textAnchor="middle" fontSize="10" fontWeight="800" className="jd-white">Rx</text>
        <text x="56" y="73" fontSize="11.5" fontWeight="700" className="jd-ink">Prescription</text>
        <text x="56" y="86" fontSize="9.5" className="jd-muted-text">Metformin 1000 mg</text>
      </g>
      {/* result node */}
      <g>
        <circle cx="38" cy="114" r="11" className="jd-green" />
        <path d="M33 114 h3.4 l1.8 -4 l2.6 7 l1.8 -3 h3.4" fill="none" className="jd-stroke-paper"
          strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <text x="56" y="112" fontSize="11.5" fontWeight="700" className="jd-ink">Result</text>
        <text x="56" y="125" fontSize="9.5" className="jd-muted-text">HbA1c 8.1%</text>
      </g>
      {/* trend chart */}
      <g>
        <rect x="140" y="28" width="74" height="94" rx="8" className="jd-mist-2 jd-stroke-line" strokeWidth="2" />
        <text x="150" y="44" fontSize="9.5" fontWeight="700" className="jd-muted-text">HbA1c trend</text>
        <rect x="148" y="88" width="58" height="18" className="jd-green-soft" />
        <path d="M148 106 h58" className="jd-stroke-line" strokeWidth="1.8" />
        <polyline points="152,66 168,58 184,72 202,80" fill="none" className="jd-stroke-sky"
          strokeWidth={S} strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="152" cy="66" r="3.6" className="jd-paper jd-stroke-sky" strokeWidth="2.2" />
        <circle cx="168" cy="58" r="3.6" className="jd-paper jd-stroke-sky" strokeWidth="2.2" />
        <circle cx="184" cy="72" r="3.6" className="jd-paper jd-stroke-sky" strokeWidth="2.2" />
        <circle cx="202" cy="80" r="4.6" className="jd-green jd-stroke-paper" strokeWidth="2" />
        <text x="148" y="118" fontSize="8.5" className="jd-muted-text">reference range</text>
      </g>
    </svg>
  );
}

export function ShareDiagram({ qr }: { qr: string }) {
  return (
    <svg viewBox="0 0 240 150" role="img" className="journey-diagram"
      aria-label="Diagram: a phone showing a QR code to share the record, with a 24 hour expiry, an access log, and a revoke button">
      <Backdrop />
      {/* phone */}
      <g>
        <rect x="26" y="12" width="66" height="126" rx="12" className="jd-navy" />
        <rect x="32" y="24" width="54" height="102" rx="7" className="jd-paper" />
        <path d="M52 18.5 h14" className="jd-stroke-baby" strokeWidth={S} strokeLinecap="round" />
        {qr
          ? <image href={qr} x="37" y="34" width="44" height="44" />
          : <g className="jd-navy">
              <rect x="39" y="36" width="12" height="12" /><rect x="67" y="36" width="12" height="12" />
              <rect x="39" y="64" width="12" height="12" /><rect x="57" y="54" width="7" height="7" />
              <rect x="69" y="66" width="9" height="9" /><rect x="55" y="69" width="6" height="6" />
            </g>}
        <text x="59" y="92" textAnchor="middle" fontSize="9.5" fontWeight="700" className="jd-ink">Share record</text>
        <rect x="40" y="98" width="38" height="16" rx="8" className="jd-mist" />
        <circle cx="49" cy="106" r="4.6" fill="none" className="jd-stroke-sky" strokeWidth="2" />
        <path d="M49 103.2 v2.8 l2 1.4" fill="none" className="jd-stroke-sky" strokeWidth="2" strokeLinecap="round" />
        <text x="56" y="109.5" fontSize="9" fontWeight="700" className="jd-sky-text">24h</text>
      </g>
      {/* signal arcs from phone to log */}
      <path d="M100 52 q10 10 0 22 M108 44 q16 18 0 38" fill="none" className="jd-stroke-sky"
        strokeWidth={S} strokeLinecap="round" />
      {/* access log card */}
      <g>
        <rect x="128" y="24" width="100" height="76" rx="10" className="jd-paper jd-stroke-navy" strokeWidth={S} />
        <text x="140" y="43" fontSize="11" fontWeight="800" className="jd-navy-text">Access log</text>
        <g>
          <circle cx="145" cy="57" r="5" className="jd-green" />
          <path d="M142.8 57.2 l1.7 1.7 l3 -3.4" fill="none" className="jd-stroke-paper" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" />
          <text x="155" y="60.5" fontSize="9" className="jd-ink">Doctor viewed</text>
          <circle cx="145" cy="76" r="5" className="jd-sky" />
          <path d="M142.8 76.2 l1.7 1.7 l3 -3.4" fill="none" className="jd-stroke-paper" strokeWidth="2"
            strokeLinecap="round" strokeLinejoin="round" />
          <text x="155" y="79.5" fontSize="9" className="jd-ink">Lab added result</text>
        </g>
        <path d="M140 90 h76" className="jd-stroke-line" strokeWidth="2" strokeLinecap="round" strokeDasharray="1 5" />
      </g>
      {/* revoke */}
      <g>
        <rect x="146" y="110" width="82" height="26" rx="13" className="jd-paper jd-stroke-danger" strokeWidth={S} />
        <circle cx="162" cy="123" r="6" fill="none" className="jd-stroke-danger" strokeWidth="2.2" />
        <path d="M158 119 l8 8" className="jd-stroke-danger" strokeWidth="2.2" strokeLinecap="round" />
        <text x="173" y="127.5" fontSize="11.5" fontWeight="800" className="jd-danger-text">Revoke</text>
      </g>
    </svg>
  );
}
