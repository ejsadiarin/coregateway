import { hash, seeded } from "@/lib/daily";
import type { Land } from "@/lib/sky";
import { FESTIVE, LAND, LIGHT, STAR } from "@/lib/sky-colors";

// The five homes in Home's sky, whose windows count the day's quests. What
// they are goes with the land: houses, towers in the city, cabins under the
// peaks, adobe in the desert. Which stands where changes with the visit.

type Pane = [x: number, y: number, wide: number, high: number];
interface Shape {
  walls: string;
  roof: string;
  windows: Pane[];
  // Where smoke leaves, and where a Christmas star hangs.
  chimney?: [number, number];
  star: [number, number];
}

const rows = (x: number, y: number, across: number, down: number, [dx, dy]: [number, number], [wide, high]: [number, number] = [3, 3.8]): Pane[] =>
  Array.from({ length: across * down }, (_, i) => [x + (i % across) * dx, y + Math.floor(i / across) * dy, wide, high]);

const COTTAGE: Shape = {
  walls: "M3-22h3v7h-3ZM-8 4V-12L0-20L8-12V-9.5L20-6V4Z",
  roof: "M-9.4-10.6L0-20L9.4-10.6M8-9.5L21.4-5.6",
  windows: [[-2.7, -10.5, 5.4, 6.4], [12, -3, 3.6, 3.6]],
  chimney: [4.5, -23],
  star: [-9.4, -6.6],
};
const HOUSES: Shape[] = [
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

const TOWERS: Shape[] = [
  // Flat, with a mast.
  { walls: "M-10 4V-50H10V4ZM-.7-50V-62H.7V-50Z", roof: "M-10-50H10", windows: rows(-7.5, -46, 3, 6, [6, 7.6]), star: [0, -59] },
  // Steps up to a spire.
  { walls: "M-12 4V-42H-8V-58H-4V-67H-.7V-79H.7V-67H4V-58H8V-42H12V4Z", roof: "M-12-42H-8V-58H-4V-67H4V-58H8V-42H12", windows: [...rows(-5.4, -54, 2, 2, [7.6, 7]), ...rows(-9, -38, 3, 4, [7.5, 8])], star: [0, -76] },
  // Low and wide, a water tank on top.
  { walls: "M-13 4V-32H13V4ZM4-32V-35H3V-43L7-46L11-43V-35H10V-32Z", roof: "M-13-32H13", windows: rows(-10, -28, 4, 3, [5.8, 8.4]), star: [-10, -29] },
  // A slanting roof.
  { walls: "M-10 4V-54L10-66V4Z", roof: "M-10-54L10-66", windows: rows(-7.5, -47, 3, 5, [6, 8.6]), star: [9, -60] },
  // Two, joined by a bridge.
  { walls: "M-13 4V-46H-3V-30H3V-58H13V4H3V-24H-3V4Z", roof: "M-13-46H-3M3-58H13", windows: [...rows(-11, -42, 2, 5, [4, 8], [2.4, 4]), ...rows(5, -54, 2, 6, [4, 8.4], [2.4, 4])], star: [-8, -43] },
];

// Along the bay: walk-ups with shops under them, among two towers.
const WALKUPS: Shape[] = [
  { walls: "M-12 4V-26H12V4ZM-12-26L-9-30H9L12-26Z", roof: "M-12-26L-9-30H9L12-26", windows: [...rows(-9, -23, 3, 2, [7.4, 8], [3.6, 4.6]), [-9, -5.6, 7, 5.6]], star: [12, -22] },
  TOWERS[2],
  { walls: "M-9 4V-36H9V4ZM2-36V-41H6V-36Z", roof: "M-10-36H10", windows: rows(-6.4, -32, 2, 4, [8, 8], [4.4, 4.6]), chimney: [4, -42], star: [-9, -31] },
  TOWERS[3],
  { walls: "M-13 4V-18L-8.6-23L-4.3-18L0-23L4.3-18L8.6-23L13-18V4Z", roof: "M-13-18L-8.6-23L-4.3-18L0-23L4.3-18L8.6-23L13-18", windows: rows(-10.6, -13, 3, 1, [8.6, 8], [4, 7]), star: [13, -14] },
];

const FRAME: Shape = {
  walls: "M-14 4L0-25L14 4Z",
  roof: "M-15 5L0-26L15 5",
  windows: [[-2.4, -14, 4.8, 5], [-5.4, -6, 4.4, 5], [1, -6, 4.4, 5]],
  star: [0, -18],
};
const CABINS: Shape[] = [
  FRAME,
  { walls: "M6-24h3v9h-3ZM-13 4V-10L0-19L13-10V4Z", roof: "M-16-8L0-19.4L16-8", windows: [[-8, -7, 4.6, 5], [3.4, -7, 4.6, 5]], chimney: [7.5, -25], star: [-13, -5] },
  COTTAGE,
  { ...FRAME, walls: `${FRAME.walls}M5-23h3v10h-3Z`, chimney: [6.5, -24] },
  // A lodge.
  { walls: "M-18 4V-12L-9-21L0-12H18V4ZM10-20h3v9h-3Z", roof: "M-20-10L-9-21L2-12H20", windows: [[-11.6, -11, 5.2, 6], [3, -8, 4, 4.6], [10, -8, 4, 4.6]], chimney: [11.5, -21], star: [18, -7] },
];

const ADOBE: Shape[] = [
  { walls: "M-15 4V-11H-4V-18H11V-9H16V4ZM-17-8H-15V-7H-17Z", roof: "M-15-11H-4V-18H11V-9H16", windows: [[-11, -7, 4, 4.6], [1.4, -14, 4.4, 5]], star: [-13, -7.6] },
  { walls: "M-9 4V-9A9 9 0 0 1 9-9V4ZM-.5-22H.5V-17H-.5Z", roof: "M-9-9A9 9 0 0 1 9-9", windows: [[-2, -11, 4, 6]], star: [9, -8] },
  { walls: "M-6 4V-27H-4V-29H-2V-27H2V-29H4V-27H6V4ZM6 4V-9H15V4Z", roof: "M-6-27H6M6-9H15", windows: [[-1.8, -22, 3.6, 5], [-1.8, -11, 3.6, 5], [8.6, -5, 3.6, 4]], star: [6, -23] },
  { walls: "M-14 4V-14H14V4ZM-8-14V-19H4V-14Z", roof: "M-14-14H-8V-19H4V-14H14", windows: [[-10, -9.6, 4, 5], [-2, -9.6, 4, 5], [6, -9.6, 4, 5]], star: [14, -10] },
  { walls: "M-12 4V-10H0A7 7 0 0 1 14-10V4Z", roof: "M-12-10H0A7 7 0 0 1 14-10", windows: [[-8, -6, 4, 4.6], [5, -9, 4, 5]], star: [-10, -6.6] },
];

const OF: Partial<Record<Land, Shape[]>> = { city: TOWERS, bay: WALKUPS, peaks: CABINS, desert: ADOBE };

// homesOf is which home stands at each of the five places, and which way it
// faces.
export function homesOf(land: Land, seed: number): { shape: Shape; flip: boolean }[] {
  const random = seeded(hash(`homes:${seed}`));
  const left = [...(OF[land] ?? HOUSES)];
  return Array.from({ length: left.length }, () => ({ shape: left.splice(Math.floor(random() * left.length), 1)[0], flip: random() < 0.4 }));
}

export function House({
  home: { shape, flip }, index, x, y, size, snowy, festive, lit, late, smokes,
}: {
  home: { shape: Shape; flip: boolean };
  index: number; x: number; y: number; size: number; snowy: boolean; festive: boolean; lit: boolean; late: number; smokes: boolean;
}) {
  const tall = shape.windows.length > 6;
  const [wx, wy, ww, wh] = shape.windows[tall ? Math.floor(shape.windows.length / 2) : 0];
  return (
    <g data-house transform={`translate(${x} ${y}) scale(${flip ? -size : size} ${size})`}>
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
          <circle className="sky-flicker" cx={tall ? 0 : wx + ww / 2} cy={wy + wh / 2} r={tall ? 30 : 20} fill="url(#lamp-glow)" style={{ animationDelay: `${-late * 17}s` }} />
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
