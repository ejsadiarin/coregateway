import { type Land, type Story, isOuting } from "@/lib/sky";
import { isWide, shoreOf } from "./sky-land";

// The shape of a story in Home's sky, in pixels: the floor or desk it is
// played on, and where its five lights hang. A story is drawn around 0,0,
// which is the middle of its floor, about 380 wide and 215 high; stageOf
// says where that goes. The words are at the bottom left (sky-land.ts).

export interface Stage {
  x: number;
  y: number;
  k: number;
}
// The rooms are close-ups; outdoors there is more to see, so people are
// smaller in it.
export function stageOf(story: Land, w: number, h: number): Stage {
  const far = isOuting(story) ? 0.78 : 1;
  if (!isWide(w)) return { x: w * 0.6, y: h * 0.585, k: (0.6 + Math.max(0, w - 390) / 1500) * (far + (1 - far) * 0.4) };
  const from = shoreOf(w);
  return { x: from + (w - from) * 0.52, y: h * 0.86, k: Math.min(1.08, (w - from) / 420) * far };
}

// cordAt is a cord across the top of the picture, hanging in swags.
export const cordAt = (x: number, w: number, h: number) => h * 0.05 + Math.abs(Math.sin((x / w) * Math.PI * (isWide(w) ? 4 : 2) + 0.5)) * h * 0.045;

const SHARES = [0.05, 0.27, 0.48, 0.71, 0.93];
// How high the lights are that hang on nothing, as shares of the sky.
const LOOSE: Partial<Record<Story, number[]>> = {
  stargazer: [0.27, 0.13, 0.22, 0.09, 0.2],
  orbit: [0.3, 0.13, 0.2, 0.08, 0.13],
  rider: [0.31, 0.19, 0.08, 0.13, 0.25],
  greenhouse: [0.2, 0.14, 0.22, 0.15, 0.2],
  cafe: [0.17, 0.13, 0.17, 0.13, 0.17],
  coder: [0.14, 0.2, 0.12, 0.19, 0.13],
  carriage: [0.085, 0.085, 0.085, 0.085, 0.085],
};

// storyLights is where the five stand, and how large.
export function storyLights(story: Story, w: number, h: number): { x: number; y: number; size: number }[] {
  const wide = isWide(w);
  const { y: floor } = stageOf(story, w, h);
  // As large outdoors as in.
  const { k } = stageOf("study", w, h);
  const from = wide ? shoreOf(w) + 40 : w * 0.08;
  const to = w * 0.94;
  return SHARES.map((share, i) => {
    const x = from + share * (to - from);
    const y = story === "sill" ? floor - 1 : story === "pier" ? floor - 2 : LOOSE[story] ? h * LOOSE[story][i] : cordAt(x, w, h);
    return { x, y, size: k * (wide ? 1.15 : 1.25) };
  });
}
