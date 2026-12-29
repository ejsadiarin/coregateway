import { type CSSProperties, type ReactNode, useMemo } from "react";
import { hash, seeded } from "@/lib/daily";
import type { Land } from "@/lib/sky";
import { AURORA, LAVA, LIGHT, METAL, SNOW, STAR, type Tones } from "@/lib/sky-colors";
import { STEPS, along, baseOf, ground, isWide, levelOf, lightsOf, ridge, sizeOf, skyline } from "./sky-land";

// The thirteen lands of Home's sky (coregateway#285). Each is a picture of
// its own, not one landscape with other things on it: its own shapes, its own
// colours (tonesOf), and little in it. Nothing here moves but light, water
// and leaves. The five lights that count quests are drawn over it
// (sky-houses.tsx), where lightsOf puts them.

export interface Drawing {
  w: number;
  h: number;
  seed: number;
  tones: Tones;
  lights: boolean;
  // Where the sun or moon is across, for its light on water.
  orbX: number;
  // Its light reaches the water.
  bright: boolean;
  // A clear night, for the northern lights.
  starry: boolean;
}

const at = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;

// Open water from y down, with the sun or moon on it.
function Water({ w, h, tones, orbX, bright, y, fill = tones.mid }: Drawing & { y: number; fill?: string }) {
  const random = seeded(hash("waves"));
  return (
    <>
      <rect y={y} width={w} height={h - y} fill={fill} />
      <rect y={y} width={w} height="1.2" fill={LIGHT.water} opacity="0.28" />
      <g stroke={LIGHT.water} strokeLinecap="round" fill="none">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <g key={i} transform={`translate(${orbX} ${y + 5 + i * 7})`} opacity={bright ? 0.6 - i * 0.07 : 0.2}>
            <path className="sky-shimmer" style={{ animationDelay: `${-i * 0.9}s`, animationDuration: `${3 + (i % 3)}s` }} d={`M${-32 + i * 4} 0H${32 - i * 4}`} strokeWidth="1.6" />
          </g>
        ))}
        {Array.from({ length: Math.round(w / 70) }, (_, i) => (
          <g key={`swell-${i}`} transform={`translate(${random() * w} ${y + 10 + random() * (h - y) * 0.6})`} opacity="0.26">
            <path className="sky-swell" style={{ animationDelay: `${-random() * 7}s`, animationDuration: `${5 + random() * 4}s` }} d="M-13 0Q-6-2.4 0 0T13 0" strokeWidth="1.1" />
          </g>
        ))}
      </g>
    </>
  );
}

const FROND = ["M0 0Q-9-9-20-3", "M0 0Q-11-3-17 8", "M0 0Q-5-12-14-13", "M0 0Q9-10 20-4", "M0 0Q11-3 16 8", "M0 0Q4-12 13-14"];
const TREES = {
  round: "M-1.6 3L-1-12H1L1.6 3ZM-13-14A8 8 0 0 1-9-25A10 10 0 0 1 9-27A8.5 8.5 0 0 1 13-13A7 7 0 0 1 4-9H-5A7 7 0 0 1-13-14Z",
  pine: "M-1.4 3V-6H1.4V3ZM0-37L6-25H3.4L9-15H5L12-4H-12L-5-15H-9L-3.4-25H-6Z",
};

function Tree({ kind, x, y, size, fill, late = 0 }: { kind: "round" | "pine" | "palm"; x: number; y: number; size: number; fill: string; late?: number }) {
  return (
    <g transform={`translate(${at(x, y)}) scale(${size})`}>
      {kind === "palm" ? (
        <g fill="none" stroke={fill} strokeLinecap="round">
          <path d="M0 3Q5-16-1-36" strokeWidth="2.6" />
          <g transform="translate(-1 -36)">
            <g className="sky-crown" strokeWidth="2.7" style={{ animationDelay: `${late}s` }}>
              <path d={FROND.join("")} />
            </g>
          </g>
        </g>
      ) : (
        <g className="sky-crown" style={{ animationDelay: `${late}s`, "--lean": "1.4deg" } as CSSProperties}>
          <path d={TREES[kind]} fill={fill} />
        </g>
      )}
    </g>
  );
}

// Trees between the five lights, never in front of one.
function Between({ drawing: { w, h, tones }, land, kind, size = 1, shares }: { drawing: Drawing; land: Land; kind: "round" | "pine" | "palm"; size?: number; shares: number[] }) {
  const spots = lightsOf(land, w, h);
  const [first, last] = [spots[0].x, spots[4].x];
  return shares.map((share, i) => {
    const x = first + share * (last - first);
    return <Tree key={share} kind={kind} x={x} y={ground(land, x, w, h) + 2} size={sizeOf(w) * size * (0.85 + (i % 3) * 0.16)} fill={tones.dark} late={-i * 1.3} />;
  });
}

// Smooth hills, two or three trees, and turbines far off.
function Hills(d: Drawing) {
  const { w, h, seed, tones } = d;
  const wide = isWide(w);
  const far = ridge(w, h, seed + 9, wide ? 260 : 130, [0.36, 0.5], false);
  const mid = ridge(w, h, seed, wide ? 330 : 170, [0.45, 0.56], false);
  return (
    <>
      <path d={along(w, 6, far, h)} fill={tones.far} />
      {(wide ? [0.2, 0.29] : [0.18, 0.36]).map((x, i) => (
        <Turbine key={x} x={w * x} y={far(w * x) + 3} size={(i ? 0.85 : 1.15) * (wide ? 1 : 0.7)} seconds={i ? 11 : 15} fill={tones.paint(SNOW)} />
      ))}
      <path d={along(w, 6, mid, h)} fill={tones.mid} />
      <path d={along(w, 4, (x) => ground("hills", x, w, h), h)} fill={tones.near} />
      <Between drawing={d} land="hills" kind="round" shares={[0.13, 0.62, 0.86]} />
    </>
  );
}

function Turbine({ x, y, size, seconds, fill }: { x: number; y: number; size: number; seconds: number; fill: string }) {
  return (
    <g transform={`translate(${at(x, y)}) scale(${size})`} fill={fill}>
      <path d="M-1.3 0L-.6-52H.6L1.3 0Z" />
      <g data-touch="windmill" transform="translate(0 -52)">
        <g className="sky-rays" style={{ animationDuration: `${seconds}s` }}>
          {[0, 120, 240].map((turn) => (
            <path key={turn} d="M-.9 0Q-2-8-.3-27Q1.6-8 .9 0Z" transform={`rotate(${turn + size * 40})`} />
          ))}
        </g>
        <circle r="1.7" />
      </g>
    </g>
  );
}

// Nothing but water, out to a low far coast, and a lighthouse.
function Sea(d: Drawing) {
  const { w, h, seed, tones, lights } = d;
  const wide = isWide(w);
  const horizon = h * (wide ? 0.55 : 0.5);
  const coast = ridge(w, h, seed, wide ? 210 : 120, [0.485, 0.56], false);
  const [x, size] = [w * (wide ? 0.92 : 0.87), wide ? 1.7 : 1.05];
  return (
    <>
      <path d={along(w, 6, (px) => Math.min(horizon, coast(px) + (px / w) * h * 0.06 + (wide ? 0 : -h * 0.03)), horizon)} fill={tones.far} />
      <Water {...d} y={horizon} />
      <rect y={h * 0.76} width={w} height={h} fill={tones.near} opacity="0.55" />
      <g transform={`translate(${x} ${h * (wide ? 0.66 : 0.57)}) scale(${size})`}>
        <defs>
          <linearGradient id="beam">
            <stop offset="0" stopColor={LIGHT.lamp} stopOpacity="0.42" />
            <stop offset="1" stopColor={LIGHT.lamp} stopOpacity="0" />
          </linearGradient>
        </defs>
        {lights && (
          <g transform="translate(0 -50)">
            <path className="sky-beam" d="M0-1L210-17V17L0 1Z" fill="url(#beam)" />
            <circle className="sky-flicker" r="17" fill="url(#lamp-glow)" />
          </g>
        )}
        <path d="M-34 4Q-26-6-14-7Q-2-13 9-7Q24-6 36 4Q0 9-34 4Z" fill={tones.dark} />
        <path d="M-5.5-7L-3.6-45H3.6L5.5-7Z" fill={tones.paint(SNOW)} />
        <path d="M-5-17L-4.6-25H4.6L5-17ZM-4.2-33L-3.8-40H3.8L4.2-33Z" fill={tones.paint(METAL.stripe)} />
        <path d="M-5.5-45H5.5V-46.6H-5.5ZM-3.8-53.5L0-58L3.8-53.5Z" fill={tones.dark} />
        <rect x="-2.6" y="-53.5" width="5.2" height="7" fill={lights ? LIGHT.lamp : LIGHT.water} />
      </g>
    </>
  );
}

// Rice terraces, one over another across the whole hill, their water
// catching the sky.
function Terraces(d: Drawing) {
  const { w, h, seed, tones } = d;
  const back = ridge(w, h, seed, isWide(w) ? 300 : 160, [0.36, 0.5], false);
  return (
    <>
      <path d={along(w, 6, back, h)} fill={tones.far} />
      {Array.from({ length: STEPS }, (_, n) => STEPS - 1 - n).map((i) => {
        const edge = along(w, 6, (x) => levelOf(i, x, w, h), h);
        return (
          <g key={i}>
            <path d={edge} fill={i % 2 ? tones.mid : tones.near} />
            {/* The wall under the edge, and the water behind it. */}
            <path d={edge} fill="none" stroke={tones.bottom} strokeOpacity="0.75" strokeWidth={isWide(w) ? 4.5 : 2.6} />
            <path d={edge} transform="translate(0 3.4)" fill="none" stroke={tones.dark} strokeOpacity="0.55" strokeWidth="2" />
          </g>
        );
      })}
      {lightsOf("terraces", w, h).slice(1, 4).map((s, i) => {
        const x = s.x + 34 * sizeOf(w);
        const level = [4, 3, 5][i];
        return <Tree key={s.x} kind="palm" x={x} y={levelOf(level, x, w, h)} size={sizeOf(w) * 0.75} fill={tones.dark} late={-i * 2} />;
      })}
    </>
  );
}

// A skyline over a river, and itself in the water.
function City(d: Drawing) {
  const { w, h, seed, tones, lights } = d;
  const base = baseOf(w, h);
  const drawn = useMemo(() => {
    const blocks = [skyline(w, h, seed + 9, [0.3, 0.5]), skyline(w, h, seed, [0.38, 0.57])];
    return blocks.map((all) => ({ all, d: `M0 ${base}${all.map((b) => `L${at(b.x, b.y)}h${b.wide.toFixed(1)}`).join("")}V${base}Z` }));
  }, [w, h, seed, base]);
  const random = seeded(seed + 6);
  return (
    <>
      <path d={drawn[0].d} fill={tones.far} />
      <path d={drawn[1].d} fill={tones.mid} />
      {/* Far windows stay small and dim: only the five towers count. */}
      <g fill={lights ? LIGHT.lamp : LIGHT.water} opacity={lights ? 0.4 : 0.22}>
        <path
          d={drawn[1].all
            .flatMap((b) =>
              Array.from({ length: Math.floor((base - b.y - 8) / 11) * Math.floor((b.wide - 6) / 8) }, (_, n) => {
                const across = Math.floor((b.wide - 6) / 8);
                return random() > 0.22 ? "" : `M${at(b.x + 4 + (n % across) * 8, b.y + 6 + Math.floor(n / across) * 11)}h2.4v3.2h-2.4Z`;
              }),
            )
            .join("")}
        />
      </g>
      <Water {...d} y={base + 4} fill={tones.near} />
      <g transform={`translate(0 ${base * 1.42 + 4}) scale(1 -0.42)`} opacity="0.3">
        <path d={drawn[1].d} fill={tones.mid} />
      </g>
      <rect y={base} width={w} height="5" fill={tones.dark} />
    </>
  );
}

// High snow, and a lake that holds it.
function Peaks(d: Drawing) {
  const { w, h, seed, tones } = d;
  const wide = isWide(w);
  const base = baseOf(w, h);
  const step = wide ? 210 : 104;
  const drawn = useMemo(() => {
    const y = ridge(w, h, seed, step, [0.24, 0.52], true);
    let snow = "";
    for (let i = 1; i * step < w + step; i += 2) {
      const [x, top] = [i * step, y(i * step)];
      const reach = step * 0.44;
      const edge = [0.18, 0.38, 0.52, 0.72].map((t, n) => at(x + reach - 2 * reach * t, y(x + reach) + (y(x - reach) - y(x + reach)) * t + (n % 2 ? 6 : -h * 0.045)));
      snow += `M${at(x - reach, y(x - reach))}L${at(x, top)}L${at(x + reach, y(x + reach))}L${edge.join("L")}Z`;
    }
    return { rock: along(w, 3, y, base), snow, back: along(w, 5, ridge(w, h, seed + 9, step * 0.8, [0.3, 0.48], true), base) };
  }, [w, h, seed, step, base]);
  const mountains = (
    <>
      <path d={drawn.rock} fill={tones.mid} />
      <path d={drawn.snow} fill={tones.paint(SNOW)} opacity="0.92" />
    </>
  );
  return (
    <>
      <path d={drawn.back} fill={tones.far} />
      {mountains}
      <Water {...d} y={base + 6} fill={tones.near} />
      <g transform={`translate(0 ${base * 1.5 + 6}) scale(1 -0.5)`} opacity="0.26">
        {mountains}
      </g>
      <path d={`M0 ${base - 1}Q${w * 0.3} ${base - 6} ${w * 0.6} ${base - 1}T${w} ${base - 2}V${base + 7}Q${w * 0.5} ${base + 11} 0 ${base + 7}Z`} fill={tones.dark} />
      {(wide ? [0.02, 0.05, 0.09, 0.3, 0.36] : []).map((x, i) => (
        <Tree key={x} kind="pine" x={w * x} y={base} size={1 + (i % 2) * 0.4} fill={tones.dark} late={-i} />
      ))}
      <Between drawing={d} land="peaks" kind="pine" size={0.95} shares={[0.12, 0.16, 0.38, 0.62, 0.82, 0.86]} />
    </>
  );
}

// One great cone, as even as Mayon, smoking.
function Volcano(d: Drawing) {
  const { w, h, tones, lights, seed } = d;
  const wide = isWide(w);
  const [x, top, foot] = [w * (wide ? 0.6 : 0.55), h * (wide ? 0.17 : 0.25), h * 0.66];
  const half = wide ? w * 0.42 : w * 0.72;
  const side = (way: number) => Array.from({ length: 13 }, (_, i) => i / 12).map((t) => at(x + way * (13 + (half - 13) * t ** 1.7), top + (foot - top) * t));
  const rim = `${at(x - 6, top + 4)}L${at(x + 4, top + 3)}`;
  return (
    <>
      <path d={along(w, 6, ridge(w, h, seed, wide ? 260 : 140, [0.5, 0.6], false), h)} fill={tones.far} opacity="0.7" />
      {[0, 1, 2, 3].map((n) => (
        <g key={n} transform={`translate(${x} ${top}) scale(5)`}>
          <circle className="sky-smoke" r="2.2" fill={STAR.soft} opacity="0" style={{ animationDuration: "13s", animationDelay: `${-n * 3.25}s` }} />
        </g>
      ))}
      <defs>
        <radialGradient id="lava-glow">
          <stop offset="0" stopColor={LAVA[0]} stopOpacity="0.7" />
          <stop offset="1" stopColor={LAVA[0]} stopOpacity="0" />
        </radialGradient>
        <linearGradient id="cone" x2="0" y2="1">
          <stop offset="0" stopColor={tones.dark} />
          <stop offset="1" stopColor={tones.far} />
        </linearGradient>
      </defs>
      {lights && <circle className="sky-blink" cx={x} cy={top} r="38" fill="url(#lava-glow)" />}
      <path d={`M${side(-1).reverse().join("L")}L${rim}L${side(1).join("L")}Z`} fill="url(#cone)" />
      {lights && <path className="sky-blink" d={`M${at(x - 2, top + 3)}q4 12-1 24t4 30`} fill="none" stroke={LAVA[0]} strokeWidth="2.2" strokeLinecap="round" />}
      <path data-touch="volcano" d={`M${at(x - 30, top + 50)}L${rim}L${at(x + 30, top + 50)}Z`} fill={tones.dark} fillOpacity="0.01" />
      {/* Mist lying round its foot. */}
      <ellipse className="sky-drift" cx={x} cy={foot - h * 0.09} rx={half * 0.8} ry={h * 0.028} fill={tones.bottom} opacity="0.55" />
      <path d={along(w, 6, (px) => ground("volcano", px, w, h) - h * 0.03 - Math.sin(px / 61) * 3, h)} fill={tones.mid} />
      <path d={along(w, 6, (px) => ground("volcano", px, w, h), h)} fill={tones.near} />
      <Between drawing={d} land="volcano" kind="palm" shares={[0.12, 0.36, 0.6, 0.83]} />
    </>
  );
}

// Dunes, each lit on one side.
function Desert({ w, h, seed, tones }: Drawing) {
  const wide = isWide(w);
  const far = ridge(w, h, seed, wide ? 340 : 190, [0.38, 0.53], false);
  const crest = (x: number) => ground("desert", x, w, h);
  // A dune falls away from its crest in a curve of shade.
  const shade = (y: (x: number) => number, x: number, reach: number) => {
    const line = Array.from({ length: 14 }, (_, i) => at(x + (reach * i) / 13, y(x + (reach * i) / 13)));
    return `M${line.join("L")}Q${at(x + reach * 0.55, y(x) + h * 0.12)} ${at(x + reach * 0.1, y(x) + h * 0.2)}Q${at(x + reach * 0.2, y(x) + h * 0.08)} ${at(x, y(x))}Z`;
  };
  const tops = [0, 1, 2, 3, 4, 5].map((i) => (i * 2 + 1) * (wide ? 340 : 190)).filter((x) => x < w * 1.1);
  return (
    <>
      <path d={along(w, 6, far, h)} fill={tones.far} />
      <path d={tops.map((x) => shade(far, x, wide ? 300 : 160)).join("")} fill={tones.mid} opacity="0.6" />
      <path d={along(w, 6, (x) => h * 0.57 + Math.sin((x / w) * 5 + 3.4) * h * 0.035, h)} fill={tones.mid} />
      <path d={along(w, 5, crest, h)} fill={tones.near} />
      {[0.1, 0.17, 0.24].map((down) => (
        <path key={down} d={along(w, 8, (x) => crest(x) + h * down + Math.sin(x / 70 + down * 20) * 4, h * 3)} fill="none" stroke={tones.mid} strokeOpacity="0.35" strokeWidth="1.4" />
      ))}
    </>
  );
}

// Inside a forest: rows of pines fading into mist, and the five great trunks
// that hold the treehouses.
function Forest({ w, h, seed, tones }: Drawing) {
  const wide = isWide(w);
  const rows = useMemo(
    () =>
      [
        { foot: 0.6, tall: 0.3, step: 26 },
        { foot: 0.68, tall: 0.38, step: 40 },
        { foot: 0.8, tall: 0.44, step: 62 },
      ].map(({ foot, tall, step }, n) => {
        const random = seeded(seed + n);
        const k = wide ? 1 : 0.7;
        let d = `M0 ${h}V${h * foot}`;
        for (let x = -step * k; x < w + step; x += step * k * (0.7 + random() * 0.6)) {
          const [half, high] = [step * k * 0.62, h * tall * (0.6 + random() * 0.5)];
          const y = h * foot;
          d += `M${at(x - half, y)}L${at(x - half * 0.45, y - high * 0.45)}H${(x - half * 0.62).toFixed(1)}L${at(x, y - high)}L${at(x + half * 0.62, y - high * 0.45)}H${(x + half * 0.45).toFixed(1)}L${at(x + half, y)}Z`;
        }
        return `${d}M0 ${h * foot - 1}H${w}V${h}H0Z`;
      }),
    [w, h, seed, wide],
  );
  const mist = (y: number, wideBy: number, late: number) => (
    <ellipse className="sky-drift" style={{ animationDelay: `${late}s` }} cx={w * 0.5} cy={h * y} rx={w * wideBy} ry={h * 0.045} fill={tones.bottom} opacity="0.4" />
  );
  return (
    <>
      <path d={rows[0]} fill={tones.far} />
      {mist(0.56, 0.6, -8)}
      <path d={rows[1]} fill={tones.mid} />
      {mist(0.65, 0.7, -21)}
      <path d={rows[2]} fill={tones.near} />
      {lightsOf("forest", w, h).map((s, i) => {
        const k = s.size;
        const foot = h * (wide ? 0.9 : 0.6);
        return (
          <g key={s.x} fill={tones.dark}>
            <path d={`M${at(s.x - 7 * k, foot)}Q${at(s.x - 4 * k, s.y)} ${at(s.x - 3 * k, -4)}H${(s.x + 3 * k).toFixed(1)}Q${at(s.x + 4 * k, s.y)} ${at(s.x + 7 * k, foot)}Z`} />
            <path d={`M${at(s.x, s.y - 26 * k)}q${(i % 2 ? 20 : -20) * k}-4 ${(i % 2 ? 34 : -34) * k}-18M${at(s.x, s.y - 42 * k)}q${(i % 2 ? -16 : 16) * k}-3 ${(i % 2 ? -28 : 28) * k}-14`} fill="none" stroke={tones.dark} strokeWidth={2.4 * k} strokeLinecap="round" />
          </g>
        );
      })}
    </>
  );
}

// Limestone islands standing out of a green sea, as in El Nido.
function Karst(d: Drawing) {
  const { w, h, seed, tones } = d;
  const wide = isWide(w);
  const horizon = h * (wide ? 0.56 : 0.5);
  const rocks = useMemo(() => {
    const random = seeded(seed + 3);
    const rock = (x: number, half: number, high: number, foot: number) => {
      // Steep, notched sides under a rounded top.
      const j = () => (random() - 0.5) * half * 0.16;
      const l = [1, 0.96, 0.99, 0.84, 0.88, 0.62, 0.36].map((k, i) => at(x - half * k + j(), foot - high * [0, 0.12, 0.3, 0.48, 0.66, 0.86, 0.96][i]));
      const r = [0.36, 0.66, 0.86, 0.82, 0.97, 0.94, 1].map((k, i) => at(x + half * k + j(), foot - high * [0.97, 0.84, 0.64, 0.5, 0.3, 0.12, 0][i]));
      return { d: `M${l.join("L")}Q${at(x, foot - high * 1.06)} ${r.join("L")}Z`, x, half, high, foot };
    };
    const u = wide ? w / 1000 : w / 520;
    return {
      far: [[0.08, 34, 0.2], [0.27, 58, 0.15], [0.5, 40, 0.24], [0.68, 66, 0.17], [0.93, 48, 0.22]].map(([x, half, high]) => rock(w * (x + (random() - 0.5) * 0.05), half * u, h * high, horizon + 2)),
      near: [[0.17, 62, 0.4], [0.6, 74, 0.44], [0.86, 52, 0.31]].map(([x, half, high]) => rock(w * (x + (random() - 0.5) * 0.04), half * u, h * high, horizon + h * 0.035)),
    };
  }, [w, h, seed, wide, horizon]);
  const spots = lightsOf("karst", w, h);
  return (
    <>
      <path d={rocks.far.map((r) => r.d).join("")} fill={tones.far} />
      <Water {...d} y={horizon} />
      {rocks.near.map((r) => (
        <g key={r.x}>
          <path d={r.d} transform={`translate(0 ${r.foot * 1.34}) scale(1 -0.34)`} fill={tones.near} opacity="0.32" />
          <path d={r.d} fill={tones.near} />
          <path d={[-0.45, 0.05, 0.5].map((k) => `M${at(r.x + r.half * k, r.foot - r.high * 0.72)}l${(r.half * 0.05).toFixed(1)} ${(r.high * 0.3).toFixed(1)}l${(-r.half * 0.07).toFixed(1)} ${(r.high * 0.22).toFixed(1)}`).join("")} fill="none" stroke={tones.paint(SNOW)} strokeOpacity="0.32" strokeWidth="2" strokeLinecap="round" />
        </g>
      ))}
      <rect y={h * 0.78} width={w} height={h} fill={tones.near} opacity="0.5" />
      {/* The walkway from hut to hut. */}
      <path d={`M${spots[0].x - 24} ${spots[0].y - 1}H${spots[4].x + 24}`} stroke={tones.dark} strokeWidth={wide ? 3 : 1.8} />
    </>
  );
}

const PUFF = [[0, 1], [0.8, 1.35], [1.75, 0.95], [2.5, 1.25], [3.4, 0.9]];

// Above the clouds: nothing under the balloons but more of them.
function Clouds({ w, h, seed, tones }: Drawing) {
  const wide = isWide(w);
  const rows = useMemo(
    () =>
      [0.62, 0.7, 0.8].map((y, n) => {
        const random = seeded(seed + n * 7);
        const r = (wide ? 34 : 20) * (1 + n * 0.35);
        let d = `M${-r * 3} ${h}V${h * y}H${w + r * 3}V${h}Z`;
        for (let x = -r * 2; x < w + r * 2; x += r * (4.1 + random() * 1.4)) {
          for (const [dx, k] of PUFF) d += `M${at(x + dx * r - r * k, h * y + 2)}a${r * k} ${r * k * 0.82} 0 0 1 ${2 * r * k} 0Z`;
        }
        return d;
      }),
    [w, h, seed, wide],
  );
  return rows.map((d, i) => (
    <path key={i} className="sky-drift" style={{ animationDuration: `${60 - i * 14}s`, animationDelay: `${-i * 13}s` }} d={d} fill={[tones.far, tones.mid, tones.near][i]} />
  ));
}

// Islands in the air, a home and a tree on each, over a floor of haze.
function Islets({ w, h, seed, tones }: Drawing) {
  const far = ridge(w, h, seed, isWide(w) ? 320 : 170, [0.6, 0.7], false);
  return (
    <>
      {[0.13, 0.31].map((x, i) => (
        <g key={x} transform={`translate(${w * x} ${h * (0.3 + i * 0.13)}) scale(${isWide(w) ? 0.8 : 0.4})`} opacity="0.7">
          <Rock fill={tones.far} top={tones.far} />
        </g>
      ))}
      <path d={along(w, 6, far, h)} fill={tones.far} opacity="0.7" />
      <path className="sky-drift" d={along(w + 60, 8, (x) => h * 0.72 + Math.sin(x / 90) * 6, h)} transform="translate(-30 0)" fill={tones.mid} opacity="0.7" />
      {lightsOf("islets", w, h).map((s, i) => (
        <g key={s.x} transform={`translate(${at(s.x, s.y + 3 * s.size)}) scale(${s.size * (isWide(w) ? 1 : 0.84)})`}>
          <Rock fill={tones.near} top={tones.paint("#7fb18c")} fall={i === 1 || i === 3} />
          <Tree kind={i % 2 ? "round" : "pine"} x={i % 2 ? -25 : 25} y={0} size={0.62} fill={tones.dark} late={-i * 1.7} />
        </g>
      ))}
    </>
  );
}

function Rock({ fill, top, fall }: { fill: string; top: string; fall?: boolean }) {
  return (
    <>
      <path d="M-38 0Q-30 12-22 15L-15 29L-8 25L-1 46L7 28L15 33L21 16Q33 12 38 0Z" fill={fill} />
      <path d="M-39 0Q-26-6 0-5T39 0Q34 6 24 4Q18 9 11 4Q2 9-6 4Q-14 9-22 4Q-32 7-39 0Z" fill={top} />
      {fall && <path className="sky-shimmer" d="M-29 2V44" stroke={LIGHT.water} strokeOpacity="0.55" strokeWidth="2.6" strokeLinecap="round" />}
    </>
  );
}

// Snow to the horizon, and on a clear night the northern lights over it.
function Aurora({ w, h, seed, tones, starry }: Drawing) {
  const wide = isWide(w);
  const random = seeded(seed + 5);
  const curtain = (y: number, tall: number, wave: number, late: number) => {
    const line = Array.from({ length: 33 }, (_, i) => (i / 32) * w * 1.3 - w * 0.15);
    const low = (x: number) => h * y + Math.sin(x / wave + late) * h * 0.05 + Math.sin(x / (wave * 2.7)) * h * 0.04;
    return `M${line.map((x) => at(x, low(x))).join("L")}L${line.reverse().map((x) => at(x + w * 0.02, low(x) - h * (tall + Math.sin(x / 57 + late) * 0.05))).join("L")}Z`;
  };
  return (
    <>
      {starry &&
        [0, 1, 2].map((i) => (
          <g key={i} opacity={0.5 - i * 0.08}>
            <defs>
              {/* Bright at its foot, gone at the top. */}
              <linearGradient id={`aurora-${i}`} x2="0" y2="1">
                <stop offset="0" stopColor={AURORA[(i + 1) % 3]} stopOpacity="0" />
                <stop offset="0.75" stopColor={AURORA[i]} stopOpacity="0.75" />
                <stop offset="1" stopColor={AURORA[i]} stopOpacity="0" />
              </linearGradient>
            </defs>
            <path className="sky-breathe" style={{ animationDuration: `${13 + i * 4}s`, animationDelay: `${-i * 5}s` }} d={curtain(0.42 - i * 0.09, 0.3, (wide ? 120 : 62) + i * 34, i * 2 + (seed % 7))} fill={`url(#aurora-${i})`} />
          </g>
        ))}
      <path d={along(w, 4, ridge(w, h, seed, wide ? 120 : 66, [0.44, 0.57], true), h)} fill={tones.far} />
      <path d={along(w, 6, (x) => h * 0.575 + Math.sin((x / w) * 4) * h * 0.018, h)} fill={tones.mid} />
      <path d={along(w, 6, (x) => ground("aurora", x, w, h), h)} fill={tones.near} />
      {/* Wind-blown ridges in the snow. */}
      <path
        d={Array.from({ length: wide ? 14 : 7 }, () => {
          const [x, y] = [random() * w, h * (0.7 + random() * 0.24)];
          return `M${at(x, y)}q22-6 46 0`;
        }).join("")}
        fill="none"
        stroke={tones.far}
        strokeOpacity="0.5"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </>
  );
}

// Lavender in rows that run to the horizon, and a row of farms along it.
function Fields(d: Drawing) {
  const { w, h, seed, tones } = d;
  const wide = isWide(w);
  const base = baseOf(w, h);
  const [vx, rows] = [w * (wide ? 0.66 : 0.6), wide ? 26 : 18];
  const reach = w * 2.6;
  const stripes: ReactNode[] = [];
  for (let i = 0; i < rows; i++) {
    const [a, b] = [i / rows, (i + 0.52) / rows].map((t) => vx - reach / 2 + t * reach);
    // They start a little apart at the horizon, as real rows do.
    const [ta, tb] = [a, b].map((x) => vx + (x - vx) * 0.17);
    stripes.push(<path key={i} d={`M${at(ta, base + 3)}L${at(tb, base + 3)}L${at(b, h)}L${at(a, h)}Z`} />);
  }
  return (
    <>
      <path d={along(w, 6, ridge(w, h, seed, wide ? 380 : 200, [0.42, 0.56], false), h)} fill={tones.far} />
      <rect y={base} width={w} height={h - base} fill={tones.near} />
      <g fill={tones.mid}>{stripes}</g>
      <path d={along(w, 9, (x) => base - 3 - Math.abs(Math.sin(x / 23)) * 5 - Math.abs(Math.sin(x / 61)) * 4, base + 4)} fill={tones.dark} opacity="0.8" />
      <Between drawing={d} land="fields" kind="round" size={0.8} shares={[0.14, 0.6]} />
    </>
  );
}

const LAND_OF: Record<Land, (d: Drawing) => ReactNode> = {
  hills: Hills, sea: Sea, terraces: Terraces, city: City, peaks: Peaks, volcano: Volcano, desert: Desert,
  forest: Forest, karst: Karst, clouds: Clouds, islets: Islets, aurora: Aurora, fields: Fields,
};

export function LandScene({ land, ...drawing }: Drawing & { land: Land }) {
  const Draw = LAND_OF[land];
  return <Draw {...drawing} />;
}

// The haze of the Milky Way, on a clear night.
export function MilkyWay({ w, h }: { w: number; h: number }) {
  return (
    <g transform={`translate(${w * 0.42} ${h * 0.22}) rotate(-9)`}>
      <defs>
        <radialGradient id="milky-way">
          <stop offset="0" stopColor={STAR.line} stopOpacity="0.1" />
          <stop offset="0.6" stopColor={STAR.line} stopOpacity="0.05" />
          <stop offset="1" stopColor={STAR.line} stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse rx={w * 0.46} ry={h * 0.3} fill="url(#milky-way)" />
      <ellipse cx={w * 0.1} cy="-8" rx={w * 0.3} ry={h * 0.15} fill="url(#milky-way)" opacity="0.8" />
    </g>
  );
}

// A lit window on the water under it.
export function OnWater({ x, y, late }: { x: number; y: number; late: number }) {
  return (
    <g transform={`translate(${at(x, y)})`} stroke={LIGHT.lamp} strokeLinecap="round" opacity="0.6">
      {[0, 1, 2].map((i) => (
        <path key={i} className="sky-shimmer" style={{ animationDelay: `${late - i}s` }} d={`M${-7 + i * 1.6} ${i * 6}H${7 - i * 1.6}`} strokeWidth="1.8" />
      ))}
    </g>
  );
}
