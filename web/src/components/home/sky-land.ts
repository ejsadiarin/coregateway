import { seeded } from "@/lib/daily";
import type { Land } from "@/lib/sky";

// The shape of the land in Home's sky, in pixels. It is low on the left,
// under the words, and climbs to a rise that the village stands along. From
// WIDE up the rise is long and starts past the words; under that (a phone, a
// tablet) it is over them, and everything on it is smaller.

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
export const shoreOf = (w: number) => (isWide(w) ? Math.max(470, w * 0.42) : w - Math.min(380, w * 0.6));
export const climbOf = (w: number) => Math.min(200, Math.max(70, w * 0.13));
// roadOf is where the road runs: under the village, and over the words where
// they reach across.
export const roadOf = (w: number, h: number) => h * (isWide(w) ? 0.87 : 0.605);

// The near roofs of a city: how wide each is beside the others, and how
// high it stands as a share of the sky's height.
const ROOFS: [number, number][] = [[0.8, 0.62], [1.1, 0.54], [0.9, 0.495], [1.15, 0.555], [1, 0.48], [1.05, 0.53], [0.7, 0.57]];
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
  if (land === "rooftops") return roofs(w, h).find((r) => x >= r.from && x < r.to)?.y ?? (x < shoreOf(w) ? low : h * 0.57);
  // Under WIDE the terraces are fewer, each deep enough to stand on.
  const [steps, climb] = land === "terraces" && !isWide(w) ? [3, 100] : [6, climbOf(w)];
  const up = smooth((x - shoreOf(w)) / climb);
  const rise = up * (1 - 0.4 * smooth((x - w * 0.92) / (w * 0.08)));
  if (land === "terraces") return low - (Math.round(rise * steps) / steps) * (low - high);
  if (land === "city") return low - rise * (low - high);
  const roll = land === "desert" ? Math.sin(x / 118) * 8 : Math.sin(x / 83) * 5 + Math.sin(x / 31) * 1.6;
  return low - rise * (low - high) + roll * (land === "hills" || land === "peaks" || land === "desert" ? 1 : up);
}

export const along = (w: number, step: number, y: (x: number) => number, h: number) => {
  let d = `M0 ${h}`;
  for (let x = 0; x <= w + step; x += step) d += `L${x} ${y(x).toFixed(1)}`;
  return `${d}L${w + step} ${h}Z`;
};

// ridge is a line of peaks across the sky, each its own height: sharp, or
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

// peaksOf is the ridge of the high peaks, with how far apart they stand: the
// snow on them is laid by it.
export const peaksOf = (w: number, h: number, seed: number) => ({ step: isWide(w) ? 150 : 84, at: ridge(w, h, seed, isWide(w) ? 150 : 84, [0.15, 0.5], true) });

// skyline is a far city's blocks across the sky, tall adding to how high
// they go.
export function skyline(w: number, h: number, seed: number, tall = 0): { x: number; wide: number; y: number }[] {
  const random = seeded(seed);
  const blocks = [];
  for (let x = 0; x < w; ) {
    const wide = 18 + random() * 34;
    // Taller towards the middle of town.
    const town = Math.exp(-(((x / w - 0.34) / 0.2) ** 2)) * 0.13;
    blocks.push({ x, wide, y: h * (0.6 - random() * (0.12 + tall) - town * (1 + tall * 3)) });
    x += wide;
  }
  return blocks;
}

// islands lie on the horizon, short of the village's headland: a
// cone, and two long low ones.
export function islands(w: number, h: number, seed: number): (x: number) => number {
  const random = seeded(seed);
  const sea = shoreOf(w);
  // A phone's sea is short, and so are they.
  const k = Math.min(1, Math.max(0.42, sea / 560));
  const cone = sea * (0.2 + random() * 0.12);
  const long = sea * (0.62 + random() * 0.1);
  const horizon = h * 0.585;
  return (x) => {
    const a = Math.max(0, 1 - Math.abs(x - cone) / (92 * k)) ** 1.5 * (0.09 + 0.06 * k);
    const b = Math.max(0, 1 - ((x - cone - 104 * k) / (78 * k)) ** 2) * 0.035;
    const c = Math.max(0, 1 - ((x - long) / (120 * k)) ** 2) * (0.04 + Math.sin(x / 17) * 0.006);
    return horizon - Math.max(a, b, c) * h;
  };
}

// Where the village's five houses stand, and how large.
const SPOTS = [0.04, 0.25, 0.44, 0.68, 0.89];
const SIZES = [0.95, 1.12, 0.92, 1.15, 1];
export const sizeOf = (w: number) => (isWide(w) ? Math.min(1.9, Math.max(1.15, 0.6 + w / 1300)) : 0.82 + Math.max(0, w - 390) / 1100);
export const riseAt = (w: number, share: number) => {
  const from = shoreOf(w) + climbOf(w) * 0.95;
  return from + share * (w * 0.965 - from);
};
export function village(land: Land, w: number, h: number): { x: number; y: number; size: number }[] {
  const tops = roofs(w, h);
  return SPOTS.map((share, i) => {
    const x = land === "rooftops" ? (tops[i + 1].from + tops[i + 1].to) / 2 + (isWide(w) ? (i % 2 ? 10 : -10) : 0) : riseAt(w, share);
    return { x, y: ground(land, x, w, h) + (land === "rooftops" ? 0 : 1), size: sizeOf(w) * SIZES[i] };
  });
}
