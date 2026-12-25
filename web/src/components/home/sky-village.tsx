import { type CSSProperties, useMemo } from "react";
import { hash, seeded } from "@/lib/daily";
import type { Land } from "@/lib/sky";
import { FESTIVE, JEEP, LAND, LIGHT, STAR } from "@/lib/sky-colors";
import { along, ground, isWide, islands, ridge, riseAt, roadOf, roofs, shoreOf, skyline, sizeOf } from "./sky-land";

// The land in Home's sky, at every width: two lines of hills or a town
// behind, something standing in each land (a lighthouse, windmills, a
// carabao, a radio mast), and a village with trees, lamps and a road along
// it. A phone has fewer trees and lamps, and everything smaller.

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

export function FarLand({ land, w, h, seed, lights }: { land: Land; w: number; h: number; seed: number; lights: boolean }) {
  const drawn = useMemo(() => {
    if (land === "sea") return { front: along(w, 5, islands(w, h, seed), h * 0.585) };
    if (land === "rooftops") {
      const blocks = skyline(w, h, seed);
      const back = skyline(w, h, seed + 9);
      const of = (all: typeof blocks, up: number) => `M0 ${h}${all.map((b) => `L${b.x.toFixed(1)} ${(b.y - up).toFixed(1)}h${b.wide.toFixed(1)}`).join("")}V${h}Z`;
      return { front: of(blocks, 0), back: of(back, h * 0.06), blocks };
    }
    const hills = land === "hills";
    const back = ridge(w, h, seed + 9, hills ? 190 : 260, [0.27, 0.45], false);
    return { front: along(w, 5, ridge(w, h, seed, hills ? 118 : 170, [0.38, 0.54], hills), h), back: along(w, 5, back, h), at: back };
  }, [land, w, h, seed]);
  return (
    <>
      {drawn.back && <path d={drawn.back} fill={LAND.far} opacity="0.2" />}
      {land === "hills" && (isWide(w) ? [0.27, 0.335, 0.41] : [0.1, 0.23, 0.41]).map((x, i) => <Windmill key={x} x={w * x} y={drawn.at!(w * x) + 3} size={[1, 0.82, 1.1][i] * (isWide(w) ? 1 : 0.72)} seconds={[13, 11, 15][i]} dark={lights} />)}
      <path d={drawn.front} fill={LAND.far} opacity={land === "sea" ? 0.6 : 0.42} />
      {drawn.blocks && <Town blocks={drawn.blocks} h={h} seed={seed} lights={lights} />}
      {drawn.blocks && <Mast x={w * (isWide(w) ? 0.36 : 0.3)} y={h * 0.5} size={isWide(w) ? 1 : 0.72} lights={lights} />}
    </>
  );
}

function Windmill({ x, y, size, seconds, dark }: { x: number; y: number; size: number; seconds: number; dark: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`} fill={STAR.soft} opacity={dark ? 0.42 : 0.8}>
      <path d="M-1.3 0L-.6-46H.6L1.3 0Z" />
      <g transform="translate(0 -46)">
        <g className="sky-rays" style={{ animationDuration: `${seconds}s` }}>
          {[0, 120, 240].map((turn) => (
            <path key={turn} d="M-.9 0Q-2-8-.3-25Q1.6-8 .9 0Z" transform={`rotate(${turn + size * 40})`} />
          ))}
        </g>
        <circle r="1.7" />
      </g>
    </g>
  );
}

// The far town's own windows: a few, small and dim, so the village's still
// read as the day's quests.
function Town({ blocks, h, seed, lights }: { blocks: { x: number; wide: number; y: number }[]; h: number; seed: number; lights: boolean }) {
  const random = seeded(seed + 6);
  return (
    <g fill={lights ? LIGHT.lamp : LIGHT.water}>
      {blocks.flatMap((b, i) => {
        const rows = Math.min(7, Math.floor((h * 0.66 - b.y) / 9));
        const across = Math.floor((b.wide - 6) / 7);
        return Array.from({ length: rows * across }, (_, n) => {
          const [on, beat] = [random(), random()];
          if (on > 0.3) return null;
          return (
            <rect
              key={`${i}-${n}`}
              className={on < 0.05 ? "sky-twinkle" : undefined}
              style={on < 0.05 ? { animationDuration: `${7 + beat * 9}s`, animationDelay: `${-beat * 9}s` } : undefined}
              x={b.x + 4 + (n % across) * 7}
              y={b.y + 5 + Math.floor(n / across) * 9}
              width="2.4"
              height="3.2"
              opacity={lights ? 0.2 + beat * 0.35 : 0.14}
            />
          );
        });
      })}
    </g>
  );
}

function Mast({ x, y, size, lights }: { x: number; y: number; size: number; lights: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path d="M-8 0L0-92L8 0M-6-22H6M-4.4-42H4.4M-2.8-60H2.8M-6-22L4.4-42M6-22L-4.4-42M-4.4-42L2.8-60M0-92V-106" fill="none" stroke={LAND.far} strokeOpacity="0.62" strokeWidth="1.5" />
      <circle className="sky-breathe" cy="-106" r={lights ? 2.4 : 1.6} fill={FESTIVE[0]} />
      {lights && (
        <g opacity="0.2">
          <circle className="sky-breathe" cy="-106" r="7" fill={FESTIVE[0]} />
        </g>
      )}
    </g>
  );
}

// A lighthouse on a rock out on the horizon. Its beam sweeps round slowly.
export function Lighthouse({ w, h, lights }: { w: number; h: number; lights: boolean }) {
  return (
    <g transform={`translate(${shoreOf(w) * 0.87} ${h * 0.59}) scale(${isWide(w) ? 1 : 0.74})`}>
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
      <path d="M-30 2Q-22-7-12-7Q-2-12 8-7Q20-7 30 2Z" fill={LAND.near} />
      <path d="M-5.5-7L-3.6-45H3.6L5.5-7Z" fill={STAR.soft} opacity={lights ? 0.5 : 0.92} />
      <path d="M-5-17L-4.6-25H4.6L5-17ZM-4.2-33L-3.8-40H3.8L4.2-33Z" fill={JEEP.stripe} opacity={lights ? 0.6 : 0.95} />
      <path d="M-5.5-45H5.5V-46.6H-5.5ZM-3.8-53.5L0-58L3.8-53.5Z" fill={LAND.near} />
      <rect x="-2.6" y="-53.5" width="5.2" height="7" fill={lights ? LIGHT.lamp : LIGHT.water} opacity={lights ? 1 : 0.6} />
    </g>
  );
}

// Outriggers pulled up at the foot of the headland: two, or one on a phone.
function Moored({ w, h }: { w: number; h: number }) {
  return (
    <>
      {(isWide(w) ? [-64, -22] : [-8]).map((dx, i) => (
        <g key={dx} transform={`translate(${shoreOf(w) + dx} ${h * (0.655 + i * 0.012)}) scale(${isWide(w) ? 1.1 + i * 0.15 : 0.72})`}>
          <g className="sky-rock" style={{ animationDelay: `${-i * 2.1}s` }}>
            <path d="M-17-3Q-12 3-6 3H6Q12 3 17-3Q8 0 0 0T-17-3Z" fill={LAND.near} />
            <path d="M-15 5H15M-7 1V5M7 1V5M0 0V-17M0-16L10-3" fill="none" stroke={LAND.near} strokeWidth="1.2" strokeLinecap="round" />
          </g>
        </g>
      ))}
    </>
  );
}

const FROND = ["M0 0Q-9-9-20-3", "M0 0Q-11-3-17 8", "M0 0Q-5-12-14-13", "M0 0Q9-10 20-4", "M0 0Q11-3 16 8", "M0 0Q4-12 13-14"];

function Palm({ x, y, size, lean, late }: { x: number; y: number; size: number; lean: number; late: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size * lean} ${size})`} fill="none" stroke={LAND.near} strokeLinecap="round">
      <path d="M0 3Q5-16-1-36" strokeWidth="2.6" />
      <g transform="translate(-1 -36)">
        <g className="sky-crown" strokeWidth="2.7" style={{ animationDelay: `${late}s` }}>
          {FROND.map((d) => (
            <path key={d} d={d} />
          ))}
          <path d="M-2 2.4h.1M2 2.6h.1" strokeWidth="4" />
        </g>
      </g>
    </g>
  );
}

function Tree({ x, y, size, pine, late, snowy }: { x: number; y: number; size: number; pine: boolean; late: number; snowy: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`} fill={LAND.near}>
      <g className="sky-crown" style={{ animationDelay: `${late}s`, "--lean": "1.4deg" } as CSSProperties}>
        {pine ? (
          <>
            <path d="M-1.4 3V-6H1.4V3ZM0-37L6-25H3.4L9-15H5L12-4H-12L-5-15H-9L-3.4-25H-6Z" />
            {snowy && <path d="M-6-25L0-37L6-25M5-15L9-15M-9-15L-5-15" fill="none" stroke={STAR.soft} strokeOpacity="0.6" strokeWidth="1.3" strokeLinecap="round" />}
          </>
        ) : (
          <path d="M-1.6 3L-1-12H1L1.6 3ZM-13-14A8 8 0 0 1-9-25A10 10 0 0 1 9-27A8.5 8.5 0 0 1 13-13A7 7 0 0 1 4-9H-5A7 7 0 0 1-13-14Z" />
        )}
      </g>
    </g>
  );
}

// A street lamp, lit from dusk.
function Lamp({ x, y, size, lights, late }: { x: number; y: number; size: number; lights: boolean; late: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      {lights && <circle className="sky-flicker" cx="5" cy="-20" r="17" fill="url(#lamp-glow)" style={{ animationDelay: `${late}s` }} />}
      <path d="M0 2V-20Q0-23 5-22.5" fill="none" stroke={JEEP.roof} strokeOpacity="0.75" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M2.8-22.5H7.2L6.4-20H3.6Z" fill={lights ? LIGHT.lamp : JEEP.roof} />
    </g>
  );
}

// A carabao in the lowest paddy, with an egret on its back.
function Carabao({ x, y, size }: { x: number; y: number; size: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path d="M-14-13Q-6-17 6-15Q11-17 14-14L20-11Q21-8 18-7.5L13-8Q11-6 9-5V1H6.6V-4H-7V1H-9.4V-4Q-13-5-14-13Z" fill={LAND.near} />
      <path d="M13-14Q9-21 3-20M15-14Q18-20 23-19" fill="none" stroke={LAND.near} strokeWidth="1.5" strokeLinecap="round" />
      <path className="sky-tail" d="M-13.5-12Q-17-8-15.5-3" fill="none" stroke={LAND.near} strokeWidth="1.1" strokeLinecap="round" />
      <path d="M-5-16v-3M-3.6-16v-3" stroke={STAR.bright} strokeWidth="0.5" opacity="0.8" />
      <path d="M-8-19Q-4-23.5-2-21Q-.6-23-1.6-25.4Q-1.2-27 .4-26.4L3-25.6L.4-25.2Q1-21-2-19Q-5-18-8-19Z" fill={STAR.soft} opacity="0.85" />
    </g>
  );
}

// Tanks, aerials and washing on the near roofs.
function RoofThings({ w, h }: { w: number; h: number }) {
  const tops = roofs(w, h);
  const s = sizeOf(w) * 0.8;
  const low = h * 0.69;
  const last = tops[4];
  const wide = isWide(w);
  return (
    <>
      <g fill={LAND.near} stroke={LAND.near}>
        {tops.map((r, i) => {
          // Narrow roofs hold only their house.
          if (!wide && i > 0 && i < 6) return null;
          const x = i % 2 ? r.from + 14 : r.to - 14;
          return i % 3 === 1 ? (
            <g key={r.from} transform={`translate(${x} ${r.y}) scale(${s})`}>
              <path d="M-7-6V-19H7V-6ZM-5-6V0M5-6V0M0-19V-22" strokeWidth="1.3" />
            </g>
          ) : (
            <g key={r.from} transform={`translate(${x} ${r.y}) scale(${s})`}>
              <path d="M0 0V-28M-7-24H7M-5-19H5" fill="none" strokeWidth="1.2" />
            </g>
          );
        })}
        {Array.from({ length: Math.floor((shoreOf(w) - 40) / 118) }, (_, i) => (
          <g key={i} transform={`translate(${44 + i * 118} ${low})`}>
            {i % 2 ? <path d="M0 0V-30M-7-26H7M-5-21H5" fill="none" strokeWidth="1.4" /> : <path d="M-10 0V-15H10V0M0-15V-19" strokeWidth="1.4" />}
          </g>
        ))}
      </g>
      {/* Washing, on the widest roof. */}
      {wide && <g transform={`translate(${last.from + 8} ${last.y})`}>
        <path d="M0 0V-18M46 0V-18M0-17Q23-12 46-17" fill="none" stroke={LAND.near} strokeWidth="1.2" />
        {[7, 17, 28, 37].map((x, i) => (
          <path key={x} className="sky-tail" style={{ animationDelay: `${-i * 0.7}s` }} d={`M${x}-14.6h6v${[8, 6, 9, 7][i]}h-6Z`} fill={[STAR.soft, JEEP.stripe, STAR.line, LIGHT.lamp][i]} opacity="0.5" />
        ))}
      </g>}
    </>
  );
}

// What stands on the near land besides the houses, and the road below them.
export function NearLand({ land, w, h, lights, snowy }: { land: Land; w: number; h: number; lights: boolean; snowy: boolean }) {
  const size = sizeOf(w);
  const at = (x: number) => ground(land, x, w, h);
  const shore = shoreOf(w);
  const random = seeded(hash(`trees:${land}`));
  const wide = isWide(w);
  const road = roadOf(w, h);
  const from = shore + 24;
  const way = w + 70 - (from + (wide ? 60 : 30));
  const lamps = Math.max(2, Math.round((w - from) / 230));
  // Gaps between the houses, as shares of the rise.
  const spots = wide ? [-0.07, 0.125, 0.165, 0.335, 0.53, 0.575, 0.785, 0.975] : [-0.1, 0.15, 0.56, 0.79, 1];
  const swell = (y: number, deep: number, wave: number) => {
    let d = `M${shore} ${h}`;
    for (let x = shore; x <= w + 12; x += 12) d += `L${x} ${(y + Math.sin(x / wave) * deep).toFixed(1)}`;
    return `${d}V${h}Z`;
  };
  // Water standing in each terrace catches the sky.
  const steps: [number, number, number][] = [];
  if (land === "terraces") {
    for (let x = 0, start = 0, y = at(0); x <= w; x += 2) {
      if (at(x) === y && x + 2 <= w) continue;
      if (x - start > 14) steps.push([start + 5, x - 7, y + 5]);
      [start, y] = [x, at(x)];
    }
  }
  return (
    <>
      <defs>
        {/* In from the left, so nothing starts at an edge beside the words. */}
        <linearGradient id="rise-in" gradientUnits="userSpaceOnUse" x1={shore} x2={shore + (wide ? 300 : 90)}>
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#fff" />
        </linearGradient>
        <mask id="rise" maskUnits="userSpaceOnUse" x={shore} y="0" width={w - shore} height={h}>
          <rect x={shore} width={w - shore} height={h} fill="url(#rise-in)" />
        </mask>
        {/* And gone by the bottom, where the day line's ground goes on. */}
        <linearGradient id="swell" x2="0" y2="1">
          <stop offset="0" stopColor={STAR.line} stopOpacity="0.07" />
          <stop offset="1" stopColor={STAR.line} stopOpacity="0" />
        </linearGradient>
      </defs>
      <g mask="url(#rise)">
        {snowy && land !== "rooftops" && <path d={Array.from({ length: Math.ceil((w - shore) / 5) + 1 }, (_, i) => `${i ? "L" : "M"}${shore + i * 5} ${(at(shore + i * 5) + 1).toFixed(1)}`).join("")} fill="none" stroke={STAR.soft} strokeOpacity="0.4" strokeWidth="2.4" strokeLinejoin="round" />}
        {/* Swells nearer than the village, so the ground isn't one flat dark. */}
        {wide && land !== "rooftops" && <path d={swell(h * 0.655, 6, 118)} fill="url(#swell)" />}
        {wide && <path d={swell(h * 0.77, 5, 171)} fill="url(#swell)" />}
      </g>

      {land === "sea" && <Moored w={w} h={h} />}
      {steps.length > 0 && <path d={steps.map(([a, b, y]) => `M${a} ${y}H${b}`).join("")} stroke={LIGHT.water} strokeOpacity="0.3" strokeWidth="1.4" strokeLinecap="round" />}
      {land === "terraces" && <Carabao x={shore + (wide ? -26 : 38)} y={at(shore + (wide ? -26 : 38)) + 1} size={size * 0.72} />}
      {land === "rooftops" ? (
        <RoofThings w={w} h={h} />
      ) : (
        spots.map((share, i) => {
          const x = riseAt(w, share);
          const tall = size * (0.78 + random() * 0.4);
          const late = -random() * 7;
          if (land === "sea" || (land === "terraces" && i % 3 !== 2)) return <Palm key={share} x={x} y={at(x)} size={tall} lean={random() < 0.5 ? -1 : 1} late={late} />;
          return <Tree key={share} x={x} y={at(x)} size={tall * 0.92} pine={land === "hills" && i % 3 !== 0} late={late} snowy={snowy} />;
        })
      )}

      <defs>
        <linearGradient id="road" gradientUnits="userSpaceOnUse" x1={from} x2={from + Math.min(220, (w - from) * 0.5)}>
          <stop offset="0" stopColor={STAR.line} stopOpacity="0" />
          <stop offset="1" stopColor={STAR.line} stopOpacity="0.13" />
        </linearGradient>
        <linearGradient id="headlight" x1="1" x2="0">
          <stop offset="0" stopColor={LIGHT.lamp} stopOpacity="0.4" />
          <stop offset="1" stopColor={LIGHT.lamp} stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x={from} y={road} width={w - from} height={wide ? 11 : 7} fill="url(#road)" />
      {Array.from({ length: lamps }, (_, i) => (
        <Lamp key={i} x={wide ? from + 110 + ((w - from - 150) / lamps) * (i + 0.2) : from + (w - from) * (0.34 + i * 0.4)} y={road} size={wide ? 1.35 : 0.8} lights={lights} late={-i * 1.7} />
      ))}
      <g className="sky-drive" style={{ "--from": `${w + 70}px`, "--to": `${w + 70 - way}px`, animationDuration: `${Math.max(18, way / 22)}s` } as CSSProperties}>
        <g transform={`translate(0 ${road + (wide ? 7 : 5)}) scale(${wide ? 1 : 0.62})`}>
          <Jeepney lights={lights} />
        </g>
      </g>
    </>
  );
}

// A jeepney, driving left.
function Jeepney({ lights }: { lights: boolean }) {
  return (
    <g data-touch="jeepney">
      {lights && <path d="M-22-8L-86-15V4L-22-4Z" fill="url(#headlight)" />}
      <path d="M-23-3V-9Q-22-11-13-11.5L-9-19H25V-3Z" fill={JEEP.body} />
      <path d="M-11-20.5H27V-18.5H-11Z" fill={JEEP.roof} />
      <path d="M-21-8.4H25V-5.6H-21Z" fill={JEEP.stripe} />
      <path d="M-10-12L-7.4-17H-3V-12ZM0-17H6V-12H0ZM8.5-17H14.5V-12H8.5ZM17-17H23V-12H17Z" fill={lights ? LIGHT.lamp : LIGHT.water} opacity={lights ? 0.9 : 0.65} />
      <circle cx="-22" cy="-7" r="1.6" fill={LIGHT.lamp} />
      <circle cx="25" cy="-7" r="1.3" fill={FESTIVE[0]} />
      {[-13, 16].map((x) => (
        <g key={x}>
          <circle cx={x} cy="-2" r="4" fill={LAND.far} />
          <circle cx={x} cy="-2" r="1.5" fill={JEEP.roof} />
        </g>
      ))}
    </g>
  );
}

interface Shape {
  walls: string;
  roof: string;
  windows: [x: number, y: number, wide: number, high: number][];
  // Where smoke leaves, and where a Christmas star hangs.
  chimney?: [number, number];
  star: [number, number];
}
const COTTAGE: Shape = {
  walls: "M3-22h3v7h-3ZM-8 4V-12L0-20L8-12V-9.5L20-6V4Z",
  roof: "M-9.4-10.6L0-20L9.4-10.6M8-9.5L21.4-5.6",
  windows: [[-2.7, -10.5, 5.4, 6.4], [12, -3, 3.6, 3.6]],
  chimney: [4.5, -23],
  star: [-9.4, -6.6],
};
// Five different houses, so the village doesn't repeat itself.
const SHAPES: Shape[] = [
  COTTAGE,
  // A nipa hut on stilts.
  {
    walls: "M-9-3.6V-10H9V-3.6ZM-13-8.6L-5-20H5L13-8.6ZM-8-4H-6.3V5H-8ZM6.3-4H8V5H6.3ZM-.8-4H.8V5H-.8ZM9-4L15 4H13L7.4-3.6Z",
    roof: "M-13-8.6L-5-20H5L13-8.6",
    windows: [[-6, -8, 4, 3.6], [1.8, -8, 4, 3.6]],
    star: [-11.5, -5],
  },
  {
    walls: "M3-29h3v8h-3ZM-8 4V-19L0-27L8-19V4Z",
    roof: "M-9.4-17.6L0-27L9.4-17.6",
    windows: [[-5.2, -16.5, 3.8, 5], [1.4, -16.5, 3.8, 5], [-5.2, -7, 3.8, 5]],
    chimney: [4.5, -30],
    star: [9.4, -13],
  },
  {
    walls: "M-16 4V-11L-8-19L-3-14L1-17.5H15L19-11H16V4Z",
    roof: "M-17.4-9.6L-8-19L-3-14L1-17.5H15L19.4-10.6",
    windows: [[-10.7, -9.5, 5.4, 6.4], [2.6, -7.6, 3.8, 4.4], [9.4, -7.6, 3.8, 4.4]],
    star: [18.4, -6.4],
  },
  COTTAGE,
];

export function House({ index, x, y, size, snowy, festive, lit, late, smokes }: { index: number; x: number; y: number; size: number; snowy: boolean; festive: boolean; lit: boolean; late: number; smokes: boolean }) {
  const shape = SHAPES[index % SHAPES.length];
  const flip = index === 4 ? -1 : 1;
  const [wx, wy, ww, wh] = shape.windows[0];
  return (
    <g data-house transform={`translate(${x} ${y}) scale(${size * flip} ${size})`}>
      {smokes &&
        shape.chimney &&
        [0, 1, 2].map((n) => (
          <g key={n} transform={`translate(${shape.chimney![0]} ${shape.chimney![1]})`}>
            <circle className="sky-smoke" r="2.2" fill={STAR.soft} opacity="0" style={{ animationDelay: `${late - n * 2.2}s` }} />
          </g>
        ))}
      <path data-touch="house" data-index={index} data-on={lit} d={shape.walls} fill={LAND.near} />
      <path d={shape.roof} fill="none" stroke={snowy ? STAR.soft : STAR.line} strokeOpacity={snowy ? 0.9 : 0.28} strokeWidth={snowy ? 1.7 : 0.7} strokeLinecap="round" strokeLinejoin="round" />
      {lit ? (
        <g className="sky-lamp" style={{ animationDelay: `${late}s` }}>
          <circle className="sky-flicker" cx={wx + ww / 2} cy={wy + wh / 2} r="20" fill="url(#lamp-glow)" style={{ animationDelay: `${-late * 17}s` }} />
          {shape.windows.map(([a, b, wide, high]) => (
            <rect key={`${a} ${b}`} x={a} y={b} width={wide} height={high} rx="0.5" fill={LIGHT.lamp} />
          ))}
        </g>
      ) : (
        <g fill={STAR.soft} opacity="0.13">
          {shape.windows.map(([a, b, wide, high]) => (
            <rect key={`${a} ${b}`} x={a} y={b} width={wide} height={high} rx="0.5" />
          ))}
        </g>
      )}
      {festive && <Parol at={shape.star} colour={FESTIVE[index % FESTIVE.length]} late={-index * 1.3} />}
    </g>
  );
}

// A parol, the star lantern of a Filipino Christmas, hung from the eaves.
function Parol({ at: [x, y], colour, late }: { at: [number, number]; colour: string; late: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M0-3V-5" stroke={STAR.line} strokeOpacity="0.6" strokeWidth="0.4" />
      <g className="sky-bulb" style={{ animationDelay: `${late}s` }}>
        <circle r="6.5" fill={colour} opacity="0.2" />
        <path d="M0-3.4L.9-1.2L3.2-1L1.5.5L2 2.8L0 1.6L-2 2.8L-1.5.5L-3.2-1L-.9-1.2Z" fill={colour} />
        <path d="M-1.7 2.8L-2.3 5.4M1.7 2.8L2.3 5.4" stroke={colour} strokeWidth="0.6" strokeLinecap="round" />
      </g>
    </g>
  );
}
