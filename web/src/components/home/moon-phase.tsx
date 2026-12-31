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

// turnOf is how far to turn litPath, drawn lit on the right while it waxes
// and on the left while it wanes, for its lit side to face that way
// (MoonLook's facing). Left out, it leans as it always did.
const turnOf = (p: number, facing: number | undefined, plain: number) => (facing === undefined ? plain : facing - (p < 0.5 ? 90 : 270));

// BigMoon is the same moon up in the sky.
export function BigMoon({ phase, facing, colour }: { phase: number; facing?: number; colour: string }) {
  const p = ((phase % 1) + 1) % 1;
  return (
    <g data-touch="moon" data-facing={facing === undefined ? undefined : Math.round(facing)} style={{ fill: colour }}>
      <circle r="28" opacity="0.13" />
      {p > 0.02 && p < 0.98 && <path d={litPath(p)} transform={`rotate(${turnOf(p, facing, -14).toFixed(1)}) scale(4)`} />}
    </g>
  );
}

// MoonPhase draws the moon small: its dark disc, and the lit part bounded by
// the terminator, an ellipse across it. It faces as it does from a place, or
// with only a hemisphere known, as an almanac prints it: lit on the right
// while it waxes, the other way round in the south.
export function MoonPhase({ phase, facing, south, className = "size-4" }: { phase: number; facing?: number; south?: boolean; className?: string }) {
  const p = ((phase % 1) + 1) % 1;
  return (
    <svg viewBox="-8 -8 16 16" className={className} aria-hidden>
      <circle r={R} fill="currentColor" opacity="0.18" />
      <circle r={R} fill="none" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1" />
      {p > 0.02 && p < 0.98 && <path d={litPath(p)} fill="currentColor" transform={`rotate(${turnOf(p, facing, south ? 180 : 0).toFixed(1)})`} />}
    </svg>
  );
}
