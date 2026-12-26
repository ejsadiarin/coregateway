import { memo } from "react";
import { BigMoon } from "@/components/home/moon-phase";
import { starfield } from "@/lib/constellation";
import { hash, seeded } from "@/lib/daily";
import { moonLightAt } from "@/lib/moon";
import { LIGHT, RIDGE, STAR } from "@/lib/sky-colors";
import { type Figure, figuresOf } from "@/lib/star-figures";

// What stands around the owner's constellation on Status (coregateway#256):
// a star chart's rings, the Milky Way, two constellations of the season,
// tonight's moon, and someone on a ridge looking up at it all. Faint, so the
// owner's own stars stay the brightest thing in the sky.

const FIELD = starfield(260, "status");

// The Milky Way's own stars: along a slanting band, thickest at its middle.
const BAND = (() => {
  const random = seeded(hash("milky way"));
  return Array.from({ length: 150 }, () => ({
    along: random(),
    off: (random() + random() + random()) / 1.5 - 1,
    r: 0.3 + random() * 0.6,
    opacity: 0.12 + random() * 0.35,
  }));
})();

function Drawn({ figure, x, y, size, named }: { figure: Figure; x: number; y: number; size: number; named?: boolean }) {
  const at = (i: number) => `${((figure.stars[i][0] * size) / 100).toFixed(1)} ${((figure.stars[i][1] * size) / 100).toFixed(1)}`;
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
      <path d={figure.lines.map((l) => l.map((i, n) => `${n ? "L" : "M"}${at(i)}`).join("")).join("")} fill="none" stroke={STAR.line} strokeOpacity="0.2" strokeDasharray="2 4" />
      {figure.stars.map(([sx, sy, light], i) => (
        <circle key={i} cx={(sx * size) / 100} cy={(sy * size) / 100} r={0.7 + light * 1.1} fill={STAR.soft} opacity={0.3 + light * 0.4} />
      ))}
      {named && (
        <text x={size / 2} y={size + 16} textAnchor="middle" fill={STAR.soft} opacity="0.6" className="font-mono text-[10px] tracking-wide">
          {figure.name}
        </text>
      )}
    </g>
  );
}

// ridge is a line of hills across the sky, closed under it.
function ridge(w: number, h: number, base: number, swing: number, beat: number, start: number): (x: number) => number {
  return (x) => h - base - Math.sin((x / w) * beat + start) * swing - Math.sin((x / w) * beat * 2.7 + start * 2) * swing * 0.35;
}
function filled(line: (x: number) => number, w: number, h: number) {
  const n = 48;
  return `M0 ${h}${Array.from({ length: n + 1 }, (_, i) => `L${((i / n) * w).toFixed(1)} ${line((i / n) * w).toFixed(1)}`).join("")}L${w} ${h}Z`;
}

const pine = (s: number) => `M0 ${-s}L${s * 0.2} ${-s * 0.6}H${s * 0.1}L${s * 0.28} ${-s * 0.28}H${s * 0.14}L${s * 0.34} ${s * 0.1}H${-s * 0.34}L${-s * 0.14} ${-s * 0.28}H${-s * 0.28}L${-s * 0.1} ${-s * 0.6}H${-s * 0.2}Z`;
// Where they stand along the ridge, and how tall.
const PINES = [[0.03, 24], [0.05, 17], [0.3, 15], [0.325, 21], [0.69, 18], [0.71, 25], [0.735, 16], [0.93, 20], [0.965, 28]] as const;

// Stargazer is a person at a telescope, a lamp at their feet; 0,0 is the
// ground between them.
function Stargazer() {
  return (
    <g>
      <circle cx="-17" cy="-3" r="16" fill="url(#chart-lamp)" className="sky-flicker" />
      <g fill={RIDGE.near} stroke={RIDGE.near} strokeLinecap="round">
        <path d="M8 1 13 -13 18 1M13 -13V1" fill="none" strokeWidth="1.5" />
        <path d="M5 -10 24 -23" strokeWidth="5" />
        <path d="M20 -20.3 26 -24.4" strokeWidth="7" strokeLinecap="butt" />
        <circle cx="-2.5" cy="-17" r="3.2" />
        <path d="M-4 -12C-8 -9 -7.5 -5 -7 1H-1C-1 -3 0 -5 0 -8L6 -9.5" strokeWidth="2" />
      </g>
      <path d="M-19 1V-4H-15V1Z" fill={LIGHT.lamp} />
    </g>
  );
}

export const ChartSky = memo(function ChartSky({ w, h, date }: { w: number; h: number; date: string }) {
  const wide = w >= 700;
  const { phase } = moonLightAt(new Date(`${date}T20:00:00`));
  const [one, two] = figuresOf(date);
  const moon = wide ? { x: w - 92, y: 74, s: 1 } : { x: w - 46, y: 48, s: 0.7 };
  // Rings about the pole, as a star chart has them.
  const pole = { x: w * (wide ? 0.44 : 0.3), y: h * 1.15 };
  const far = ridge(w, h, wide ? 74 : 60, 13, 7, 0.6);
  const mid = ridge(w, h, wide ? 58 : 50, 9, 9, 2.4);
  const near = ridge(w, h, wide ? 48 : 44, 6, 6, 4.4);
  const stands = w * (wide ? 0.47 : 0.5);
  const slant = (along: number, off: number) => ({ x: w * (0.1 + along * 0.95), y: h * (0.95 - along * 0.95) + off * h * 0.17 });
  return (
    <>
      <defs>
        <radialGradient id="chart-lamp">
          <stop offset="0" stopColor={LIGHT.lampGlow} stopOpacity="0.55" />
          <stop offset="1" stopColor={LIGHT.lampGlow} stopOpacity="0" />
        </radialGradient>
        <radialGradient id="chart-moon">
          <stop offset="0.3" stopColor={LIGHT.moon} stopOpacity="0.2" />
          <stop offset="1" stopColor={LIGHT.moon} stopOpacity="0" />
        </radialGradient>
        <radialGradient id="chart-milk">
          <stop offset="0" stopColor={STAR.line} stopOpacity="0.17" />
          <stop offset="1" stopColor={STAR.line} stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse
        rx={Math.hypot(w, h) * 0.52}
        ry={h * 0.3}
        fill="url(#chart-milk)"
        transform={`translate(${w * 0.575} ${h * 0.475}) rotate(${(-Math.atan2(h, w) * 180) / Math.PI})`}
      />
      {BAND.slice(0, wide ? 150 : 60).map((s, i) => {
        const { x, y } = slant(s.along, s.off);
        return <circle key={i} cx={x} cy={y} r={s.r} fill={STAR.soft} opacity={s.opacity} />;
      })}
      <g fill="none" stroke={STAR.line} strokeOpacity="0.1">
        {[0.55, 0.8, 1.05].map((r, i) => (
          <circle key={r} cx={pole.x} cy={pole.y} r={r * h * 1.05} strokeDasharray={i === 1 ? "1 7" : undefined} />
        ))}
      </g>
      {FIELD.slice(0, Math.round(Math.min(260, Math.max(90, w / 6)))).map((f, i) => (
        <circle
          key={i}
          className="sky-twinkle"
          cx={f.x * w}
          cy={f.y * h}
          r={f.r}
          fill={STAR.soft}
          style={{ opacity: f.opacity, animationDelay: `${-f.delay}s`, animationDuration: `${f.beat}s` }}
        />
      ))}
      {wide ? (
        <>
          {w >= 1000 && <Drawn figure={one} x={w * 0.42} y={24} size={92} named />}
          <Drawn figure={two} x={w * 0.68} y={18} size={104} named />
        </>
      ) : (
        <Drawn figure={two} x={w * 0.6} y={16} size={62} />
      )}
      <g transform={`translate(${moon.x} ${moon.y}) scale(${moon.s})`}>
        <circle r="74" fill="url(#chart-moon)" />
        <BigMoon phase={phase} colour={LIGHT.moon} />
      </g>
      <g className="sky-shooting">
        <path d={`M${w * 0.62} ${h * 0.1}l70 -26`} stroke={STAR.bright} strokeWidth="1.4" strokeLinecap="round" />
      </g>
      <path d={filled(far, w, h)} fill={RIDGE.far} />
      <path d={filled(mid, w, h)} fill={RIDGE.mid} />
      <g fill={RIDGE.near}>
        {PINES.filter((_, i) => wide || i % 2 === 0).map(([x, s]) => (
          <path key={x} d={pine(s)} transform={`translate(${(x * w).toFixed(1)} ${near(x * w).toFixed(1)})`} />
        ))}
      </g>
      <g transform={`translate(${stands.toFixed(1)} ${near(stands).toFixed(1)}) scale(${wide ? 1.3 : 1})`}>
        <Stargazer />
      </g>
      <path d={filled(near, w, h)} fill={RIDGE.near} />
    </>
  );
});
