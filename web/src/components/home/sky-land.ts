import { seeded } from "@/lib/daily";
import { type Wild, hasWater, isAfloat } from "@/lib/sky";

// The shape of the wilds in Home's sky, in pixels (village-land.ts and
// story-land.ts have the other two kinds): where the ground runs and
// where the five lights that count the day's quests stand. The words are at
// the bottom left. From WIDE up everything lit stands right of them; under
// that (a phone, a tablet) above them, across the whole width.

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

// shoreOf is where the words end on a wide screen: 456px at most.
export const shoreOf = (w: number) => (isWide(w) ? Math.max(480, w * 0.42) : 0);

// baseOf is the height most lands meet the sky or the water at.
export const baseOf = (w: number, h: number) => h * (isWide(w) ? 0.63 : 0.56);

// levelOf is the edge of one of the rice terraces, from 0 at the foot up.
export const STEPS = 7;
export function levelOf(i: number, x: number, w: number, h: number): number {
  const [foot, rise] = isWide(w) ? [0.86, 0.062] : [0.63, 0.045];
  const climb = 0.35 + 1.05 * smooth(x / w);
  return h * (foot - i * rise * climb) + Math.sin(x / (w * 0.085) + i * 0.9) * h * 0.012 + Math.sin(x / (w * 0.21) - i * 0.5) * h * 0.02;
}

// ground is how high the near land stands at x.
export function ground(land: Wild, x: number, w: number, h: number): number {
  const base = baseOf(w, h);
  if (hasWater(land)) return h * 0.69;
  if (isAfloat(land)) return h * 0.72;
  switch (land) {
    case "terraces":
      return levelOf(2, x, w, h);
    case "hills":
      return base - Math.sin((x / w) * 3.4 - 1.2) * h * (isWide(w) ? 0.055 : 0.028) + Math.sin(x / 47) * 2;
    case "desert":
      return base - h * 0.02 + Math.sin((x / w) * 6.2 + 0.6) * h * 0.045;
    case "aurora":
      return base + Math.sin((x / w) * 5 + 2) * h * 0.022;
    case "volcano":
      return base + Math.sin((x / w) * 4) * h * 0.014;
    default:
      return base;
  }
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

// skyline is a city's blocks across the sky, their tops between two heights.
export function skyline(w: number, h: number, seed: number, [top, foot]: [number, number]): { x: number; wide: number; y: number }[] {
  const random = seeded(seed);
  const blocks = [];
  for (let x = 0; x < w; ) {
    const wide = 18 + random() * 34;
    blocks.push({ x, wide, y: h * (foot - random() ** 2 * (foot - top)) });
    x += wide;
  }
  return blocks;
}

export const sizeOf = (w: number) => (isWide(w) ? Math.min(1.9, Math.max(1.15, 0.6 + w / 1300)) : 0.82 + Math.max(0, w - 390) / 1100);

const SHARES = [0.05, 0.27, 0.48, 0.71, 0.93];
const SIZES = [0.95, 1.12, 0.92, 1.15, 1];
// How high each stands where nothing holds it, as shares of the sky.
const HEIGHTS: Partial<Record<Wild, [wide: number[], narrow: number[]]>> = {
  sea: [[0.63, 0.7, 0.6, 0.67, 0.62], [0.545, 0.575, 0.53, 0.57, 0.54]],
  karst: [[0.64, 0.64, 0.64, 0.64, 0.64], [0.565, 0.565, 0.565, 0.565, 0.565]],
  forest: [[0.5, 0.38, 0.54, 0.35, 0.47], [0.44, 0.34, 0.5, 0.36, 0.45]],
  clouds: [[0.5, 0.31, 0.57, 0.36, 0.52], [0.42, 0.29, 0.5, 0.27, 0.46]],
  islets: [[0.46, 0.33, 0.56, 0.37, 0.5], [0.39, 0.29, 0.48, 0.31, 0.43]],
};

// lightsOf is where the five lights stand, and how large.
export function lightsOf(land: Wild, w: number, h: number): { x: number; y: number; size: number }[] {
  const wide = isWide(w);
  const from = wide ? shoreOf(w) + 40 : w * 0.08;
  // The sea's lighthouse has the right end to itself.
  const to = w * (land === "sea" ? (w >= 1100 ? 0.8 : wide ? 0.86 : 0.72) : 0.94);
  return SHARES.map((share, i) => {
    const x = from + share * (to - from);
    const high = HEIGHTS[land]?.[wide ? 0 : 1][i];
    const y = high ? h * high : land === "terraces" ? levelOf([2, 4, 3, 5, 4][i], x, w, h) : ground(land, x, w, h);
    return { x, y: y + (isAfloat(land) ? 0 : 1), size: sizeOf(w) * SIZES[i] * (land === "clouds" ? 1.15 : 1) };
  });
}
