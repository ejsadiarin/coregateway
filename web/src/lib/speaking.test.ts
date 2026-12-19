import { describe, expect, it } from "vitest";
import { GAMES, OPENERS_A_ROUND, clockText, gameOf, openersFor, phaseAt, practiceNoteOf, practiceNoteText, reflectionOf, roundSeconds, subjectOf } from "./speaking";
import { addDays } from "./daily";

describe("the game of the day", () => {
  it("is never the same two days running", () => {
    const ids = Array.from({ length: 120 }, (_, i) => gameOf(addDays("2026-12-17", i)).id);
    expect(ids.some((id, i) => i > 0 && id === ids[i - 1])).toBe(false);
    expect(new Set(ids).size).toBe(GAMES.length);
  });

  it("takes one to three minutes when it is timed", () => {
    for (const g of GAMES) {
      const s = roundSeconds(g);
      if (s !== undefined) expect(s, g.name).toSatisfy((n: number) => n >= 60 && n <= 180);
    }
  });
});

it("PREP moves through its four parts in two minutes", () => {
  const phases = GAMES.find((g) => g.id === "prep")!.phases!;
  expect([0, 19, 20, 55, 99, 100, 119].map((s) => phases[phaseAt(phases, s).index].name)).toEqual([
    "Point", "Point", "Reason", "Evidence", "Evidence", "Point", "Point",
  ]);
  expect(phaseAt(phases, 500)).toEqual({ index: 3, left: 0 });
});

it("Incident update and Make the case each have something to talk about, in four parts", () => {
  for (const id of ["incident", "case"]) {
    const g = GAMES.find((x) => x.id === id)!;
    expect(subjectOf(g, undefined)).not.toBe("");
    expect(g.phases).toHaveLength(4);
  }
});

it("a new round is about something else, with six different openers", () => {
  const words = GAMES[0];
  expect(subjectOf(words, "banana", () => 0)).not.toBe("banana");
  expect(new Set(openersFor()).size).toBe(OPENERS_A_ROUND);
});

it("Reflect looks back on the month on its last day, the week on Sundays, else the day", () => {
  expect(["2026-12-17", "2026-12-20", "2026-12-31", "2027-02-28"].map((d) => reflectionOf(d).over)).toEqual([
    "day", "week", "month", "month",
  ]);
});

it("reads a clock", () => {
  expect([600, 59.2, 0, -3].map(clockText)).toEqual(["10:00", "1:00", "0:00", "0:00"]);
});

describe("practice notes (coregateway#225)", () => {
  it("are headed with the tag, the game and the subject, and read back", () => {
    const text = practiceNoteText({ game: "One sentence", subject: " DNS ", text: " Lost my train of thought.\nNext: one point, then an analogy. " });
    expect(text).toBe("#articulation · One sentence · DNS\nLost my train of thought.\nNext: one point, then an analogy.");
    expect(practiceNoteOf(text)).toEqual({ game: "One sentence", subject: "DNS", text: "Lost my train of thought.\nNext: one point, then an analogy." });
  });

  it("leave out an empty subject, and never read another note as one", () => {
    expect(practiceNoteText({ game: "Finish the thought", subject: "", text: "ok" })).toBe("#articulation · Finish the thought\nok");
    expect(practiceNoteOf("#articulation · Finish the thought\nok")).toEqual({ game: "Finish the thought", subject: "", text: "ok" });
    expect(practiceNoteOf("milk, eggs #articulation")).toBeNull();
    expect(practiceNoteOf("#articulationx · a\nb")).toBeNull();
  });
});
