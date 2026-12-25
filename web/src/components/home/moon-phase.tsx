const R = 7;

// litPath is the lit part of a moon of radius 7.
function litPath(phase: number): string {
  const p = ((phase % 1) + 1) % 1;
  const waxing = p < 0.5;
  const rx = R * Math.abs(Math.cos(2 * Math.PI * p));
  const crescent = p < 0.25 || p > 0.75;
  // The limb, top to bottom, round the lit side; then the terminator back
  // up, bulging towards the lit side for a crescent, away for a gibbous.
  const limb = waxing ? 1 : 0;
  const term = waxing ? (crescent ? 0 : 1) : crescent ? 1 : 0;
  return `M0 ${-R}A${R} ${R} 0 0 ${limb} 0 ${R}A${rx.toFixed(2)} ${R} 0 0 ${term} 0 ${-R}Z`;
}

// BigMoon is the same moon up in a wide sky, over its mark on the day line.
export function BigMoon({ phase, south, colour }: { phase: number; south?: boolean; colour: string }) {
  const p = ((phase % 1) + 1) % 1;
  return (
    <g data-touch="moon" fill={colour}>
      <circle r="28" opacity="0.13" />
      {p > 0.02 && p < 0.98 && <path d={litPath(p)} transform={`rotate(-14) scale(${south ? -4 : 4} 4)`} />}
    </g>
  );
}

// MoonPhase draws the moon as it looks: its dark disc, and the lit part
// bounded by the terminator, an ellipse across it. Lit on the right while
// it waxes, seen from the north; the other way round in the south.
export function MoonPhase({ phase, south, className = "size-4" }: { phase: number; south?: boolean; className?: string }) {
  const p = ((phase % 1) + 1) % 1;
  return (
    <svg viewBox="-8 -8 16 16" className={className} aria-hidden>
      <circle r={R} fill="currentColor" opacity="0.18" />
      <circle r={R} fill="none" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1" />
      {p > 0.02 && p < 0.98 && <path d={litPath(p)} fill="currentColor" transform={south ? "scale(-1 1)" : undefined} />}
    </svg>
  );
}
