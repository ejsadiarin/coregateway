import { seeded } from "@/lib/daily";
import type { Land } from "@/lib/sky";

// The shape of the land in Home's sky, in pixels. A phone's land is low on
// the left, under the words, and climbs to a small village at the right
// edge. From WIDE up there is room for a landscape: past the words the land
// climbs to a long rise that the village stands along, nearer and larger.

export const WIDE = 760;
export const isWide = (w: number) => w >= WIDE;
// How far in from each side the day line's track starts on a wide screen.
// The sun and moon cross the sky over the same stretch, so each stands right
// above its mark on the line.
export const RAIL = 136;

export const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

// shoreOf is where the low land, or the open water, ends and the village's
// land begins. On a wide screen it is clear of the words, 456px at most.
export const shoreOf = (w: number) => (isWide(w) ? Math.max(470, w * 0.42) : w - 210);
export const climbOf = (w: number) => Math.min(200, w * 0.13);

// The near roofs of a wide city: how wide each is beside the others, and how
// high it stands as a share of the sky's height.
const ROOFS: [number, number][] = [[0.8, 0.62], [1.1, 0.54], [0.9, 0.495], [1.15, 0.555], [1, 0.48], [1.05, 0.53], [0.7, 0.6]];
const ROOFS_WIDE = ROOFS.reduce((sum, [wide]) => sum + wide, 0);
export function roofs(w: number, h: number): { from: number; to: number; y: number }[] {
  const start = shoreOf(w);
  const unit = (w - start) / ROOFS_WIDE;
  let x = start;
  return ROOFS.map(([wide, high]) => ({ from: x, to: (x += wide * unit), y: h * high }));
}

// ground is how high the near land stands at x.
export function ground(land: Land, x: number, w: number, h: number): number {
  const low = h * 0.69;
  const high = h * 0.5;
  if (isWide(w)) {
    if (land === "rooftops") return roofs(w, h).find((r) => x >= r.from && x < r.to)?.y ?? (x < shoreOf(w) ? low : h * 0.6);
    const up = smooth((x - shoreOf(w)) / climbOf(w));
    const rise = up * (1 - 0.4 * smooth((x - w * 0.92) / (w * 0.08)));
    if (land === "terraces") return low - (Math.round(rise * 6) / 6) * (low - high);
    const roll = Math.sin(x / 83) * 5 + Math.sin(x / 31) * 1.6;
    return low - rise * (low - high) + roll * (land === "hills" ? 1 : up);
  }
  const village = smooth((x - (w - 210)) / 110);
  if (land === "rooftops") return low - (low - high) * (x > w - 118 ? 1 : 0);
  if (land === "terraces") return low - (Math.round(village * 5) / 5) * (low - high);
  const roll = land === "hills" ? Math.sin(x / 47) * 5 + Math.sin(x / 19) * 1.5 : 0;
  return low - village * (low - high) + roll * (1 - village);
}

export const along = (w: number, step: number, y: (x: number) => number, h: number) => {
  let d = `M0 ${h}`;
  for (let x = 0; x <= w + step; x += step) d += `L${x} ${y(x).toFixed(1)}`;
  return `${d}L${w + step} ${h}Z`;
};

// ridge is a line of peaks across a wide sky, each its own height: sharp, or
// worn down.
export function ridge(w: number, h: number, seed: number, step: number, [top, foot]: [number, number], sharp: boolean): (x: number) => number {
  const random = seeded(seed);
  const peaks = Array.from({ length: Math.ceil(w / step) + 3 }, (_, i) => h * (i % 2 ? top + random() * 0.1 : foot - random() * 0.05));
  return (x) => {
    const i = Math.floor(x / step);
    const t = x / step - i;
    return peaks[i] + (peaks[i + 1] - peaks[i]) * (sharp ? t : smooth(t));
  };
}

// skyline is a far city's blocks across a wide sky.
export function skyline(w: number, h: number, seed: number): { x: number; wide: number; y: number }[] {
  const random = seeded(seed);
  const blocks = [];
  for (let x = 0; x < w; ) {
    const wide = 18 + random() * 34;
    // Taller towards the middle of town.
    const town = Math.exp(-(((x / w - 0.34) / 0.2) ** 2)) * 0.13;
    blocks.push({ x, wide, y: h * (0.6 - random() * 0.12 - town) });
    x += wide;
  }
  return blocks;
}

// islands lie on a wide sea's horizon, short of the village's headland: a
// cone, and two long low ones.
export function islands(w: number, h: number, seed: number): (x: number) => number {
  const random = seeded(seed);
  const sea = shoreOf(w);
  const cone = sea * (0.2 + random() * 0.12);
  const long = sea * (0.62 + random() * 0.1);
  const horizon = h * 0.585;
  return (x) => {
    const a = Math.max(0, 1 - Math.abs(x - cone) / 92) ** 1.5 * 0.15;
    const b = Math.max(0, 1 - ((x - cone - 104) / 78) ** 2) * 0.035;
    const c = Math.max(0, 1 - ((x - long) / 120) ** 2) * (0.04 + Math.sin(x / 17) * 0.006);
    return horizon - Math.max(a, b, c) * h;
  };
}

// Where the village's five houses stand on a wide screen, and how large.
const SPOTS = [0.04, 0.25, 0.44, 0.68, 0.89];
const SIZES = [0.95, 1.12, 0.92, 1.15, 1];
export const wideSize = (w: number) => Math.min(1.9, Math.max(1.15, 0.6 + w / 1300));
export const riseAt = (w: number, share: number) => {
  const from = shoreOf(w) + climbOf(w) * 0.95;
  return from + share * (w * 0.965 - from);
};
export function wideHouses(land: Land, w: number, h: number): { x: number; y: number; size: number }[] {
  const tops = roofs(w, h);
  return SPOTS.map((share, i) => {
    const x = land === "rooftops" ? (tops[i + 1].from + tops[i + 1].to) / 2 + (i % 2 ? 10 : -10) : riseAt(w, share);
    return { x, y: ground(land, x, w, h) + (land === "rooftops" ? 0 : 1), size: wideSize(w) * SIZES[i] };
  });
}
