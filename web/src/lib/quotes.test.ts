import { expect, it } from "vitest";
import { addDays } from "./daily";
import { reminderOf } from "./quotes";
import { TECHNIQUES } from "./techniques";

const days = (n: number) => Array.from({ length: n }, (_, i) => addDays("2026-12-24", i));

it("mixes the owner's lines with the techniques, never one two days running", () => {
  const seen = days(200).map((d) => reminderOf(["Drink water."], true, d)!.do);
  expect(new Set(seen).size).toBe(TECHNIQUES.length + 1);
  expect(seen.some((s, i) => i > 0 && s === seen[i - 1])).toBe(false);
});

it("shows only the owner's lines with the techniques off, and nothing with neither", () => {
  expect(new Set(days(20).map((d) => reminderOf(["a", "b"], false, d)!.do))).toEqual(new Set(["a", "b"]));
  expect(reminderOf([], false, "2026-12-24")).toBeUndefined();
});

it("has no technique twice, and always words to try where it says what not to", () => {
  expect(new Set(TECHNIQUES.map((t) => t.do)).size).toBe(TECHNIQUES.length);
  for (const t of TECHNIQUES) if (t.not) expect(t.say, t.do).toBeTruthy();
});
