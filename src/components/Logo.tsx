export default function Logo({ size = 34 }: { size?: number }) {
  return (<span className="inline-flex items-center gap-2">
    <svg width={size} height={size * 0.62} viewBox="0 0 86 52" aria-label="MedLink logo">
      <rect x="4" y="10" width="44" height="32" rx="16" fill="none" stroke="#2e9e6e" strokeWidth="8"/>
      <rect x="38" y="10" width="44" height="32" rx="16" fill="none" stroke="#7fd6ac" strokeWidth="8"/>
    </svg><span className="text-xl font-bold">Med<span className="text-link-light">Link</span></span></span>);
}
