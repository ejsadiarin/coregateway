import { describe, expect, it } from "vitest";
import { addDays } from "./daily";
import { allGreetings, greetingOf, litWindows, orbAt, sceneOf, skyOf, timeOfDay, weatherText } from "./sky";
import { SKY, skyAt } from "./sky-colors";

const year = Array.from({ length: 366 }, (_, i) => addDays("2026-12-17", i));

describe("the scene", () => {
  it("is never the same two days running, whatever the weather, and stays all day", () => {
    for (const sky of [undefined, "clear", "rain", "storm"] as const) {
      const scenes = year.map((d) => sceneOf(d, "night", sky));
      expect(scenes.some((s, i) => i > 0 && s.land === scenes[i - 1].land)).toBe(false);
    }
    expect(sceneOf("2026-12-17", "night", "rain")).toEqual(sceneOf("2026-12-17", "night", "rain"));
  });

  it("has only details that belong", () => {
    for (const date of year) {
      expect(sceneOf(date, "morning", "clear").detail).not.toMatch(/fireflies|lightning/);
      expect(sceneOf(date, "night", "rain").detail).not.toMatch(/fireflies|birds/);
      expect(sceneOf(date, "midday", "rain").detail).not.toMatch(/kite|plane/);
      expect(sceneOf(date, "night", "clear").detail).not.toMatch(/kite|plane/);
      if (sceneOf(date, "midday", "clear").detail === "kite") expect(sceneOf(date, "midday", "clear").land).not.toBe("sea");
      const { land, detail } = sceneOf(date, "night", "clear");
      if (detail === "boat") expect(land).toBe("sea");
      if (detail === "train") expect(land).not.toBe("sea");
    }
  });
});

it("reads the hour and the weather code", () => {
  expect([0, 5, 9, 10, 13, 14, 17, 19, 23].map(timeOfDay)).toEqual([
    "late", "morning", "morning", "midday", "midday", "afternoon", "dusk", "night", "night",
  ]);
  expect([0, 3, 48, 53, 65, 81, 75, 86, 95].map(skyOf)).toEqual([
    "clear", "cloud", "fog", "drizzle", "rain", "rain", "snow", "snow", "storm",
  ]);
});

describe("the sky through the day", () => {
  it("moves the sun from the left to the right, highest at noon", () => {
    const [seven, noon, four] = [420, 720, 960].map((m) => orbAt(m));
    expect(seven.x).toBeLessThan(noon.x);
    expect(noon.x).toBeLessThan(four.x);
    expect(noon.y).toBeLessThan(seven.y);
    expect(noon.y).toBeLessThan(four.y);
    expect([seven, noon, four].some((o) => o.moon)).toBe(false);
    expect([orbAt(1200).moon, orbAt(0).moon, orbAt(240).moon]).toEqual([true, true, true]);
  });

  it("rises and sets when the place's sun does, sinking out of sight first", () => {
    const day = { rise: 380, set: 1050 };
    expect(orbAt(370, day)).toMatchObject({ moon: false });
    expect(orbAt(370, day).y).toBeGreaterThan(0.46);
    expect(orbAt(715, day).y).toBeCloseTo(0.14, 2);
    expect(orbAt(1100, day).moon).toBe(true);
    expect(orbAt(200, day).moon).toBe(true);
  });

  it("moves a little each minute, never in a jump", () => {
    for (let m = 0; m < 1440; m++) {
      const a = orbAt(m);
      const b = orbAt((m + 1) % 1440);
      if (a.moon === b.moon) expect(Math.abs(a.x - b.x) + Math.abs(a.y - b.y)).toBeLessThan(0.01);
    }
  });

  it("holds each part's colours, and turns into the next around the hour it starts", () => {
    expect(skyAt(660)).toMatchObject({ top: SKY.midday[0], bottom: SKY.midday[1] });
    expect(skyAt(480)).toMatchObject({ top: SKY.morning[0] });
    const turning = skyAt(600).top;
    expect(turning).not.toBe(SKY.morning[0]);
    expect(turning).not.toBe(SKY.midday[0]);
    expect(skyAt(0).top).toMatch(/^#[0-9a-f]{6}$/);
  });
});

it("lights a window for the first quest cleared, and the last only for all of them", () => {
  expect([0, 1, 4, 5].map((n) => litWindows(n, 5))).toEqual([0, 1, 4, 5]);
  expect([litWindows(1, 20), litWindows(19, 20), litWindows(1, 1), litWindows(0, 0)]).toEqual([1, 4, 5, 0]);
});

describe("the greeting", () => {
  const at = (more: object) => greetingOf({ date: "2026-12-17", time: "late", cleared: 0, total: 5, ...more });

  it("goes by the weather, the hour and what is left", () => {
    expect(["Late night, soft rain", "Rain on the roof", "Only rain is awake"]).toContain(at({ sky: "rain" }));
    expect(at({ sky: "rain", cleared: 5 })).toMatch(/clear|lit|Done/);
    expect(at({ time: "night", cleared: 4 })).toBe("One quest left tonight");
    expect(at({ time: "morning", total: 0 })).toBe(at({ time: "morning" }));
  });

  it("changes from day to day, not from visit to visit", () => {
    const week = year.slice(0, 14).map((date) => at({ date, sky: "clear" }));
    expect(new Set(week).size).toBe(3);
    expect(week.some((g, i) => g === week[i - 1])).toBe(false);
  });

  // Checked in a browser at 360px too (e2e/home.spec.ts).
  it("stays short enough for two lines beside the village", () => {
    expect(allGreetings().filter((g) => g.length > 26)).toEqual([]);
  });
});

it("says to move indoors only when it's wet and a body quest is open", () => {
  expect(weatherText({ temperature: 25.6, sky: "rain" }, "Manila", true)).toBe("26° and raining in Manila. Move indoors today");
  expect(weatherText({ temperature: 25.6, sky: "rain" }, "Manila", false)).toBe("26° and raining in Manila");
  expect(weatherText({ temperature: 31, sky: "clear" }, "Manila", true)).toBe("31° and clear in Manila");
});
