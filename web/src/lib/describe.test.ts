import { describe, expect, it } from "vitest";
import { addDays } from "./daily";
import { MADE_UP, aboutOf, KINDS, KIND_IDS, MINUTES, climb, describeSubject, gameToday, partsOf, stepFor, type Ladder } from "./describe";
import { gameOf } from "./speaking";

const D = "2026-12-24";

it("fills exactly the minutes asked for, with more to say in a long round", () => {
  for (const kind of KIND_IDS)
    for (const m of MINUTES) {
      const parts = partsOf(kind, m);
      expect(parts.reduce((n, p) => n + p.seconds, 0), `${kind} ${m}`).toBe(m * 60);
      expect(parts).toHaveLength(m >= 3 ? 6 : 4);
    }
  expect(partsOf("business", 1, true).map((p) => p.seconds)).toEqual([120, 15, 15, 15, 15]);
});

it("has no subject twice, and shuffles to another", () => {
  for (const kind of KIND_IDS) {
    const { subjects } = KINDS[kind];
    expect(new Set(subjects).size).toBe(subjects.length);
    expect(describeSubject(kind, subjects[0], () => 0)).toBe(subjects[1]);
  }
});

it("says what a made-up business does, and nothing about a real one", () => {
  for (const name of Object.keys(MADE_UP)) expect(aboutOf("business", name)).toBe(MADE_UP[name]);
  expect(aboutOf("business", "Netflix")).toBeUndefined();
});

describe("the ladder", () => {
  it("goes 1, 2, 3, 5 minutes over four days, then joins the other games", () => {
    let l: Ladder = { climbed: 0 };
    const seen = [];
    for (let i = 0; i < 4; i++) {
      const date = addDays(D, i);
      expect(gameToday(date, l).id).toBe("describe");
      const step = stepFor(l, date);
      seen.push(`${step.minutes} ${step.kind}`);
      l = climb(l, date, step.minutes);
      // Climbed today: another round today is the same step, and climbs no more.
      expect(stepFor(l, date)).toEqual(step);
      expect(gameToday(date, l).id).toBe("describe");
      expect(climb(l, date, 5)).toBe(l);
    }
    expect(seen).toEqual(["1 object", "2 concept", "3 business", "5 work"]);
    const after = addDays(D, 4);
    expect(gameToday(after, l)).toBe(gameOf(after));
    expect(stepFor(l, after).minutes).toBe(5);
  });

  it("waits through a missed day, and a round shorter than the step doesn't climb", () => {
    const l: Ladder = { climbed: 1, on: D };
    const later = addDays(D, 9);
    expect(stepFor(l, later)).toEqual({ minutes: 2, kind: "concept" });
    expect(climb(l, later, 1)).toBe(l);
    expect(climb(l, later, 3)).toEqual({ climbed: 2, on: later });
  });
});
