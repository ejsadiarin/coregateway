import { hash, seeded } from "@/lib/daily";
import type { QuestSummary } from "@/types/quest";

// The Status page's constellation (coregateway#213): one star per day that
// had quests, left to right, higher the more of them were cleared.

export interface DayStar {
  date: string;
  scheduled: number;
  cleared: number;
  // Cleared as a share of scheduled, 0 to 1.
  share: number;
  // Where it sits, as shares of the sky's width and height.
  x: number;
  y: number;
  // Its size, and its own twinkle, so no two are in step.
  size: number;
  delay: number;
  beat: number;
}

// The band of the sky stars may sit in, from the top.
const TOP = 0.16;
const BOTTOM = 0.84;

export function starsOf(days: QuestSummary["days"]): DayStar[] {
  const last = Math.max(1, days.length - 1);
  return days.flatMap((d, i) => {
    if (d.scheduled === 0) return [];
    const random = seeded(hash(d.date));
    const share = d.cleared / d.scheduled;
    // A little off true, so a run of equal days is a constellation, not a ruler.
    const drift = (random() - 0.5) * 0.07;
    return [
      {
        ...d,
        share,
        x: 0.04 + (i / last) * 0.92,
        y: BOTTOM - share * (BOTTOM - TOP) + drift,
        size: 1.4 + share * 2.2,
        delay: random() * 4,
        beat: 2.6 + random() * 2.8,
      },
    ];
  });
}

// fullMonth says every day with quests was cleared in full: a whole month of
// them glows as one.
export const fullMonth = (stars: DayStar[]) => stars.length >= 28 && stars.every((s) => s.share >= 1);

// nearest is the star closest to x (a share of the width).
export function nearest(stars: DayStar[], x: number): number {
  let best = 0;
  stars.forEach((s, i) => {
    if (Math.abs(s.x - x) < Math.abs(stars[best].x - x)) best = i;
  });
  return best;
}

export interface Speck {
  x: number;
  y: number;
  r: number;
  opacity: number;
  delay: number;
  beat: number;
}

// starfield is the faint sky behind, the same each visit.
export function starfield(count: number, name = "field"): Speck[] {
  const random = seeded(hash(name));
  return Array.from({ length: count }, () => ({
    x: random(),
    y: random(),
    r: 0.4 + random() * 0.7,
    opacity: 0.15 + random() * 0.4,
    delay: random() * 6,
    beat: 3 + random() * 5,
  }));
}
