import { hash, seeded } from "@/lib/daily";
import type { Land } from "@/lib/sky";
import { FESTIVE, LAND, LIGHT, METAL, PAINT, SNOW, STAR, type Tones } from "@/lib/sky-colors";

// The five lights in Home's sky, which count the day's quests. What holds
// them goes with the land: houses, towers, cabins, boats, huts over the water,
// tents, igloos, treehouses or hot-air balloons. Which stands where changes
// with the visit.

type Pane = [x: number, y: number, wide: number, high: number];
interface Shape {
  walls: string;
  roof: string;
  windows: Pane[];
  // Where smoke leaves, and where a Christmas star hangs.
  chimney?: [number, number];
  // Details over the walls, lighter than they are.
  trim?: string;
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

const HUT = HOUSES[1];
// Over the water, on longer stilts.
const STILTS: Shape[] = [
  { ...HUT, walls: `${HUT.walls}M-8 4H-6.3V11H-8ZM6.3 4H8V11H6.3ZM-.8 4H.8V11H-.8Z` },
  {
    walls: "M-12-4V-12H12V-4ZM-16-10.6L-8-22H8L16-10.6ZM-11-4H-9.3V11H-11ZM9.3-4H11V11H9.3ZM-.8-4H.8V11H-.8Z",
    roof: "M-16-10.6L-8-22H8L16-10.6",
    windows: [[-9, -9.6, 4, 4], [-2, -9.6, 4, 4], [5, -9.6, 4, 4]],
    star: [14, -7],
  },
];

// Outriggers with a lamp under the awning, one with its sail up.
const HULL = "M-22-3Q-15 3-8 3H9Q16 3 24-6Q17-1 9-1H-9Q-16-1-22-3ZM-16 6H17V7.2H-16ZM-9 1H-7.6V7H-9ZM9 1H10.4V7H9Z";
const BOAT: Shape = {
  walls: `${HULL}M-8-1V-9H-7V-1ZM7-1V-9H8V-1ZM-11-8.6Q0-14 11-8.6Z`,
  roof: "M-11-8.6Q0-14 11-8.6",
  windows: [[-3, -7, 6, 5]],
  star: [-10, -6],
};
const BOATS: Shape[] = [
  BOAT,
  { walls: `${HULL}M-.6-1V-38H.6V-1Z`, trim: "M2-36Q17-20 15-5H2Z", roof: "M-22-3Q-15 1-8 1", windows: [[-8, -6, 5, 4.6]], star: [0, -38] },
];

const TENTS: Shape[] = [
  { walls: "M-17 4L-11-8L0-21L11-8L17 4ZM-.5-26H.5V-20H-.5Z", trim: "M-11-8L0-21L-4-8L-7 4H-12ZM4-8L0-21L11-8L12 4H7Z", roof: "M-11-8L0-21L11-8", windows: [[-2.8, -8, 5.6, 12]], star: [0, -25] },
  { walls: "M-23 4L-17-8L-9-13L0-8.6L9-13L17-8L23 4Z", trim: "M-17-8L-9-13L-9 4H-16ZM0-8.6L9-13L9 4H2Z", roof: "M-17-8L-9-13L0-8.6L9-13L17-8", windows: [[-6, -5, 5, 9], [11, -4, 4, 8]], star: [-9, -12] },
];

const IGLOO: Shape = {
  walls: "M-14 4A14 15 0 0 1 14 4ZM9 4V-2A5.4 5.4 0 0 1 20-2V4Z",
  trim: "M-13-1H8V-.2H-13ZM-10.4-6H10V-5.2H-10.4ZM-1-11V-6H-.2V-11ZM-6-6V-1H-5.2V-6ZM4-6V-1H4.8V-6Z",
  roof: "M-13.6 0A14 15 0 0 1 13.6 0",
  windows: [[11.6, -3, 6, 7]],
  star: [-9, -8],
};

// A cabin on a platform; its trunk is the forest's (sky-lands.tsx).
const TREEHOUSE: Shape = {
  walls: "M-17 1H17V4H-17ZM-10 1V-11L0-20L10-11V1ZM-15-6H-14V1H-15ZM14-6H15V1H14ZM-17-6.6H-10V-5.6H-17ZM10-6.6H17V-5.6H10Z",
  roof: "M-13-8.6L0-20.4L13-8.6",
  windows: [[-6.4, -8, 4.6, 5.4], [1.8, -8, 4.6, 5.4]],
  star: [-12, -5],
};

// The burner is what lights up.
const BALLOON: Shape = {
  walls: "M0-52C19-52 24-38 21-27C18-16 9-9 6-4H-6C-9-9-18-16-21-27C-24-38-19-52 0-52ZM-4.4 2H4.4L3.6 8H-3.6Z",
  trim: "M0-52C7-46 9-36 8-27C6-16 3-9 2-4H-2C-3-9-6-16-8-27C-9-36-7-46 0-52Z",
  roof: "M-5.6-4L-4 2M5.6-4L4 2",
  windows: [[-2, -2.6, 4, 3.4]],
  star: [0, 8],
};

const five = (...shapes: Shape[]) => Array.from({ length: 5 }, (_, i) => shapes[i % shapes.length]);
const OF: Partial<Record<Land, Shape[]>> = {
  city: TOWERS, peaks: CABINS, sea: five(BOAT, BOATS[1], BOAT), karst: five(...STILTS), desert: five(...TENTS), aurora: five(IGLOO),
  forest: five(TREEHOUSE), clouds: five(BALLOON), terraces: five(HUT, HUT, COTTAGE), volcano: five(HUT, COTTAGE),
  downtown: TOWERS, bay: WALKUPS, alps: CABINS, caravan: ADOBE,
};

// fillOf is what a home is painted: a dark shape on its land, or cloth and
// snow in the light there is.
function fillOf(land: Land, index: number, tones?: Tones): string {
  if (!tones) return LAND.near;
  if (land === "clouds") return tones.paint(FESTIVE[index % FESTIVE.length]);
  if (land === "desert") return tones.paint(PAINT[(index * 2) % PAINT.length]);
  if (land === "aurora") return tones.paint("#a9c6dc");
  return tones.dark;
}

// homesOf is which home stands at each of the five places, and which way it
// faces.
export function homesOf(land: Land, seed: number): { shape: Shape; flip: boolean }[] {
  const random = seeded(hash(`homes:${seed}`));
  const left = [...(OF[land] ?? HOUSES)];
  return Array.from({ length: left.length }, () => ({ shape: left.splice(Math.floor(random() * left.length), 1)[0], flip: random() < 0.4 }));
}

export function House({
  land, tones, home: { shape, flip }, index, x, y, size, snowy, festive, lit, late, smokes,
}: {
  land: Land;
  // A village has none: it stands dark against the sky.
  tones?: Tones;
  home: { shape: Shape; flip: boolean };
  index: number; x: number; y: number; size: number; snowy: boolean; festive: boolean; lit: boolean; late: number; smokes: boolean;
}) {
  const tall = shape.windows.length > 6;
  const [wx, wy, ww, wh] = shape.windows[tall ? Math.floor(shape.windows.length / 2) : 0];
  // The balloon glows whole; the rest around their windows.
  const glow = land === "clouds" ? { cx: 0, cy: -26, r: 40 } : { cx: tall ? 0 : wx + ww / 2, cy: wy + wh / 2, r: tall ? 30 : 20 };
  return (
    <g data-house transform={`translate(${x} ${y}) scale(${flip ? -size : size} ${size})`}>
      {smokes &&
        shape.chimney &&
        [0, 1, 2].map((n) => (
          <g key={n} transform={`translate(${shape.chimney![0]} ${shape.chimney![1]})`}>
            <circle className="sky-smoke" r="2.2" fill={STAR.soft} opacity="0" style={{ animationDelay: `${late - n * 2.2}s` }} />
          </g>
        ))}
      <path data-touch="house" data-index={index} data-on={lit} d={shape.walls} fill={fillOf(land, index, tones)} />
      {shape.trim && tones && <path d={shape.trim} fill={land === "aurora" ? tones.paint("#7ea3bf") : land === "sea" ? tones.paint(METAL.stripe) : tones.paint(SNOW)} opacity={land === "aurora" ? 0.5 : 0.75} />}
      <path d={shape.roof} fill="none" stroke={snowy ? STAR.soft : STAR.line} strokeOpacity={snowy ? 0.9 : 0.28} strokeWidth={snowy ? 1.7 : 0.7} strokeLinecap="round" strokeLinejoin="round" />
      {lit ? (
        <g className="sky-lamp" style={{ animationDelay: `${late}s` }}>
          <circle className="sky-flicker" {...glow} fill="url(#lamp-glow)" style={{ animationDelay: `${-late * 17}s` }} />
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
