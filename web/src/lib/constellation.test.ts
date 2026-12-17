import { describe, expect, it } from "vitest";
import { fullMonth, nearest, starfield, starsOf } from "./constellation";
import { addDays } from "./daily";

const days = (n: number, cleared: (i: number) => number, scheduled = 4) =>
  Array.from({ length: n }, (_, i) => ({ date: addDays("2026-11-18", i), scheduled, cleared: cleared(i) }));

describe("starsOf", () => {
  it("puts a fuller day higher, and none on a day with no quests", () => {
    const stars = starsOf([
      { date: "2026-12-15", scheduled: 4, cleared: 0 },
      { date: "2026-12-16", scheduled: 0, cleared: 0 },
      { date: "2026-12-17", scheduled: 4, cleared: 4 },
    ]);
    expect(stars.map((s) => s.date)).toEqual(["2026-12-15", "2026-12-17"]);
    expect(stars[1].y).toBeLessThan(stars[0].y);
    expect(stars[1].size).toBeGreaterThan(stars[0].size);
  });

  it("keeps every star on the sky, in order", () => {
    const stars = starsOf(days(30, (i) => i % 5));
    expect(stars.every((s, i) => s.x > 0 && s.x < 1 && s.y > 0 && s.y < 1 && (i === 0 || s.x > stars[i - 1].x))).toBe(true);
  });
});

it("a month glows as one only when every day was full", () => {
  expect(fullMonth(starsOf(days(30, () => 4)))).toBe(true);
  expect(fullMonth(starsOf(days(30, (i) => (i === 12 ? 3 : 4))))).toBe(false);
  expect(fullMonth(starsOf(days(5, () => 4)))).toBe(false);
});

it("a tap finds the nearest star", () => {
  const stars = starsOf(days(30, () => 2));
  expect([0, 0.5, 1].map((x) => nearest(stars, x))).toEqual([0, 14, 29]);
});

it("the starfield is the same each visit", () => {
  expect(starfield(5)).toEqual(starfield(5));
});
