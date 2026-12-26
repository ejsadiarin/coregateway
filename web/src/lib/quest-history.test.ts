import { describe, expect, it } from "vitest";
import type { Quest } from "@/types/quest";
import { addDays } from "./daily";
import { FEWEST, daysShown, historyOf, percent, weekdaysOf } from "./quest-history";
import { figuresOf } from "./star-figures";

// 2026-12-26 is a Saturday.
const TODAY = "2026-12-26";
const days = (from: number) =>
  Array.from({ length: 30 }, (_, i) => ({ date: addDays(TODAY, i - 29), scheduled: i >= from ? 2 : 0, cleared: i >= from ? 1 : 0 }));

it("shows from the first day with a quest, but never fewer than two weeks", () => {
  expect(daysShown(days(0))).toHaveLength(30);
  expect(daysShown(days(10))).toHaveLength(20);
  expect(daysShown(days(27))).toHaveLength(FEWEST);
  expect(daysShown(days(30))).toHaveLength(FEWEST);
});

it("adds up by weekday, Monday first", () => {
  const week = weekdaysOf(days(27)); // Thu, Fri, Sat
  expect(week.map((d) => d.scheduled)).toEqual([0, 0, 0, 2, 2, 2, 0]);
  expect(percent(week[4])).toBe(50);
  expect(percent(week[0])).toBe(0);
});

describe("historyOf", () => {
  const quest = {
    starts_on: "2026-12-23", days: [3, 5, 6], goal: 20, step: 5, unit: "min",
    recent: [{ date: "2026-12-23", progress: 10, goal: 20 }, { date: "2026-12-24", progress: 20, goal: 20 }, { date: TODAY, progress: 5, goal: 10 }],
  } as Quest;
  it("is null before it began and on days it wasn't due, unless done anyway", () => {
    const dates = [-4, -3, -2, -1, 0].map((n) => addDays(TODAY, n));
    // Tue before it, Wed half, Thu not due but done, Fri missed, Sat by today's goal.
    expect(historyOf(quest, dates)).toEqual([null, 0.5, 1, 0, 0.25]);
  });
});

it("has two constellations for every month, on the chart", () => {
  for (let m = 1; m <= 12; m++) {
    for (const f of figuresOf(`2026-${String(m).padStart(2, "0")}-10`)) {
      expect(f.lines.flat().every((i) => i < f.stars.length)).toBe(true);
    }
  }
  expect(figuresOf(TODAY)[1].name).toBe("Orion");
});
