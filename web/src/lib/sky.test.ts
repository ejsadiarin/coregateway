import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays } from "./daily";
import { LANDS, type Sky, type TimeOfDay, allGreetings, greetingOf, litWindows, orbAt, sceneOf, skyOf, timeOfDay, weatherText } from "./sky";
import { lightsOf } from "@/components/home/sky-land";
import { SKY, skyAt, tonesOf } from "./sky-colors";
import { APART, dealVisit, rememberVisit } from "./sky-visit";

const year = Array.from({ length: 366 }, (_, i) => addDays("2026-12-17", i));

describe("the scene", () => {
  const every = LANDS.flatMap((land) => Array.from({ length: 60 }, (_, seed) => ({ land, seed })));
  const shown = (time: TimeOfDay, sky?: Sky) => every.map((v) => sceneOf(v, time, sky));

  it("is the same for one visit, and differs between visits to one land", () => {
    expect(sceneOf({ land: "city", seed: 7 }, "night", "rain")).toEqual(sceneOf({ land: "city", seed: 7 }, "night", "rain"));
    const looks = new Set(every.filter((v) => v.land === "city").map((v) => sceneOf(v, "night", "clear").details.join()));
    expect(looks.size).toBeGreaterThan(4);
  });

  it("has one thing in the air at most, and often none", () => {
    for (const [time, sky] of [["midday", "clear"], ["dusk", "cloud"], ["night", "clear"]] as const) {
      const counts = shown(time, sky).map((s) => s.details.length);
      expect(Math.max(...counts)).toBe(1);
      const none = counts.filter((n) => n === 0).length / counts.length;
      expect(none).toBeGreaterThan(0.25);
      expect(none).toBeLessThan(0.55);
    }
  });

  it("has only details that belong", () => {
    const all = (time: TimeOfDay, sky?: Sky) => shown(time, sky).flatMap((s) => s.details).join();
    expect(all("morning", "clear")).not.toMatch(/lanterns|lightning|comet|satellite|ufo/);
    expect(all("night", "clear")).not.toMatch(/kite|balloons|glider/);
    expect(all("night", "cloud")).not.toMatch(/comet|satellite|ufo/);
    expect(all("midday", "rain")).toMatch(/^,*$/);
    expect(all("midday", "storm")).toMatch(/^(lightning,?)+$/);
    // The clouds have five balloons of their own.
    expect(shown("midday", "clear").filter((s) => s.land === "clouds").flatMap((s) => s.details)).not.toContain("balloons");
  });

  it("shows every detail to someone", () => {
    const seen = new Set([...shown("midday", "clear"), ...shown("dusk", "clear"), ...shown("night", "clear"), ...shown("night", "storm")].flatMap((s) => s.details));
    expect(seen.size).toBe(10);
  });
});

describe("the lands", () => {
  it("each have their own colours, darker by night", () => {
    const light = (hex: string) => [1, 3, 5].reduce((sum, i) => sum + parseInt(hex.slice(i, i + 2), 16), 0);
    expect(new Set(LANDS.map((l) => tonesOf(l, 720).mid)).size).toBe(LANDS.length);
    for (const land of LANDS) {
      const [noon, late] = [tonesOf(land, 720), tonesOf(land, 120)];
      for (const tone of ["far", "mid", "near"] as const) expect(light(late[tone])).toBeLessThan(light(noon[tone]));
    }
  });

  it("keep the five lights in the picture, apart, and above a phone's words", () => {
    for (const land of LANDS) {
      for (const [w, h] of [[360, 336], [390, 336], [800, 368], [1440, 368], [2200, 368]]) {
        const lights = lightsOf(land, w, h);
        expect(lights).toHaveLength(5);
        lights.forEach((l, i) => {
          expect(l.x, `${land} ${w}`).toBeGreaterThan(w >= 760 ? 456 : 0);
          expect(l.x, `${land} ${w}`).toBeLessThan(w);
          expect(l.y, `${land} ${w}`).toBeLessThan(h * (w >= 760 ? 0.8 : 0.6));
          if (i) expect(l.x - lights[i - 1].x).toBeGreaterThan(w * 0.04);
        });
      }
    }
  });
});

describe("the visit", () => {
  beforeEach(() => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("deals no land again within the next few openings", () => {
    const lands = Array.from({ length: 200 }, () => {
      const visit = dealVisit("");
      rememberVisit(visit);
      rememberVisit(visit);
      return visit.land;
    });
    lands.forEach((land, i) => expect(lands.slice(Math.max(0, i - APART), i)).not.toContain(land));
    expect(new Set(lands).size).toBe(LANDS.length);
  });

  it("gives the scene the address asks for, and survives bad storage", () => {
    expect(dealVisit("?sky=city-7")).toEqual({ land: "city", seed: 7 });
    expect(dealVisit("?sky=karst").land).toBe("karst");
    localStorage.setItem("core:home-sky", '{"no":1}');
    expect(LANDS).toContain(dealVisit("?sky=atlantis").land);
    localStorage.setItem("core:home-sky", "not json");
    expect(LANDS).toContain(dealVisit("").land);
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
