import { expect, it, vi } from "vitest";
import { addDays } from "./daily";
import { addQuotes, reminderOf, saveQuotes, STARTING_QUOTES } from "./quotes";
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

it("adds lines after the ones already there, none twice, and says when it couldn't", () => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  });
  expect(addQuotes("Drink water.\n\n Stretch. ")).toBe(true);
  expect(kept.get("home:quotes")).toBe([...STARTING_QUOTES, "Drink water.", "Stretch."].join("\n"));
  saveQuotes(["Stretch."]);
  addQuotes("Stretch.\nSleep.");
  expect(kept.get("home:quotes")).toBe("Stretch.\nSleep.");
  vi.stubGlobal("localStorage", {
    getItem: () => null,
    setItem: () => {
      throw new Error("blocked");
    },
  });
  expect(addQuotes("Walk.")).toBe(false);
  vi.unstubAllGlobals();
});

it("keeps the day's line while the list changes, until that line goes or the day does", () => {
  const day = "2026-12-24";
  const kept = `${day}\nStretch.`;
  for (const more of [["a"], ["a", "b"], ["a", "b", "c"]]) expect(reminderOf([...more, "Stretch."], true, day, kept)!.do).toBe("Stretch.");
  expect(reminderOf(["a"], false, day, kept)!.do).toBe("a");
  expect(reminderOf(["a", "b", "Stretch."], false, "2026-12-25", kept)).toEqual(reminderOf(["a", "b", "Stretch."], false, "2026-12-25"));
});
