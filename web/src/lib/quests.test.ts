import { describe, expect, it } from "vitest";
import {
  EXTRAS, STARTERS, afterTap, changesOf, countsOn, dayOf, daysText, fieldsError, isCleared, linkOf, newQuest, noteText, partTap,
  partsLeft, positionBetween, questCreateItem, tally,
  questDayItem, questDeleteItem, questEditItem, questsOn, withQueuedQuests, withToday,
} from "./quests";
import type { Quest } from "@/types/quest";
import type { OutboxItem } from "@/lib/outbox";

const now = new Date("2026-12-17T00:00:00Z");
const today = "2026-12-17"; // a Thursday
const made = (seq = 0, at = now) => ({ account: "me", now: at, seq });
const quest = (more: Partial<Quest> = {}): Quest => ({ ...newQuest(STARTERS[0], 1, "2026-12-01", now, "q1"), ...more });

describe("which quests are today's", () => {
  it("leaves out other weekdays, archived quests and ones not started", () => {
    const list = [
      quest(),
      quest({ id: "fri", days: [5] }),
      quest({ id: "old", archived_at: "2026-12-10T00:00:00Z" }),
      quest({ id: "later", starts_on: "2026-12-18" }),
    ];
    expect(questsOn(list, today).map((q) => q.id)).toEqual(["q1"]);
  });

  it("says the days in words", () => {
    expect([[1, 2, 3, 4, 5, 6, 7], [5, 4, 3, 2, 1], [6, 7], [5, 1]].map(daysText)).toEqual([
      "Every day", "Weekdays", "Weekends", "Mon, Fri",
    ]);
  });
});

describe("tapping a quest's check", () => {
  it("does and undoes a tick", () => {
    expect(afterTap(quest(), today)).toBe(1);
    expect(afterTap(quest({ recent: [{ date: today, progress: 1, goal: 1 }] }), today)).toBe(0);
  });

  it("adds a step to a counted one, stopping at its goal, and takes one back once cleared", () => {
    const learn = (progress: number) => quest({ goal: 20, step: 15, recent: [{ date: today, progress, goal: 20 }] });
    expect(afterTap(learn(0), today)).toBe(15);
    expect(afterTap(learn(15), today)).toBe(20);
    expect(afterTap(learn(20), today)).toBe(5);
  });
});

describe("quests with writes still waiting", () => {
  const day = (progress: number, at: string, seq: number) =>
    questDayItem(made(seq, new Date(at)), quest(), today, progress);

  it("shows a tick at once", () => {
    const [q] = withQueuedQuests([quest()], [day(1, "2026-12-17T01:00:00Z", 1)])!;
    expect(isCleared(q, today)).toBe(true);
    expect(q.queued).toEqual({ state: "waiting" });
  });

  it("keeps one item per day, so taps made offline send once", () => {
    const a = day(1, "2026-12-17T01:00:00Z", 1);
    const b = day(0, "2026-12-17T02:00:00Z", 2);
    expect(a.key).toBe(b.key);
    expect(a.path).toBe("/api/coreban/quests/q1/days/2026-12-17");
  });

  it("makes, edits, archives and deletes", () => {
    const fresh = newQuest({ ...STARTERS[3], title: " Learn " }, 2, today, now, "new");
    const items: OutboxItem[] = [
      questCreateItem(made(1), fresh),
      questEditItem(made(2), fresh, { title: "Study" }),
      questDayItem(made(3), fresh, today, 5),
      questEditItem(made(4), quest(), { archived: true }),
    ];
    const list = withQueuedQuests([quest()], items)!;
    expect(list.map((q) => [q.id, q.title, !!q.archived_at])).toEqual([["q1", "Move", true], ["new", "Study", false]]);
    expect(list[1].recent).toEqual([{ date: today, progress: 5, goal: 20 }]);
    expect(items[1].after).toEqual(["new"]);
    expect(withQueuedQuests([quest()], [questDeleteItem(made(5), quest())])).toEqual([]);
  });

  it("doesn't show a refused tick as done, but says why", () => {
    const refused: OutboxItem = { ...day(1, "2026-12-17T01:00:00Z", 1), state: "refused", reason: "No" };
    const [q] = withQueuedQuests([quest()], [refused])!;
    expect(isCleared(q, today)).toBe(false);
    expect(q.queued).toEqual({ state: "refused", reason: "No" });
  });
});

it("an edit sends only what changed, and a goal with its unit and step", () => {
  const q = quest();
  expect(changesOf(q, { ...q, title: "Move ", days: [7, 6, 5, 4, 3, 2, 1] })).toEqual({});
  expect(changesOf(q, { ...q, goal: 30, unit: "min", step: 10 })).toEqual({ goal: 30, unit: "min", step: 10 });
});

it("the quests offered can all be saved", () => {
  expect([...STARTERS, ...EXTRAS].map(fieldsError).filter(Boolean)).toEqual([]);
  expect(fieldsError({ ...STARTERS[3], step: 30 })).toMatch(/Each tap/);
});

it("a moved quest lands between its neighbours", () => {
  const others = [quest({ position: 1 }), quest({ position: 2 })];
  expect([0, 1, 2].map((i) => positionBetween(others, i))).toEqual([0, 1.5, 3]);
});

it("the last 30 days take today from this device, and fill in days since coreban summed up", () => {
  const ticked = quest({ recent: [{ date: "2026-12-16", progress: 1, goal: 1 }, { date: today, progress: 1, goal: 1 }] });
  const s = withToday(
    { from: "2026-11-16", to: "2026-12-15", areas: [], streaks: [],
      days: Array.from({ length: 30 }, (_, i) => ({ date: new Date(Date.UTC(2026, 10, 16 + i)).toISOString().slice(0, 10), scheduled: 2, cleared: 1 })) },
    [ticked], today,
  );
  expect(s.days).toHaveLength(30);
  expect(s.days[0].date).toBe("2026-11-18");
  expect(s.days.slice(-2)).toEqual([
    { date: "2026-12-16", scheduled: 1, cleared: 1 },
    { date: today, scheduled: 1, cleared: 1 },
  ]);
});

describe("a quest with parts (coregateway#223)", () => {
  const parts = [
    { name: "Workout or 20-minute walk", goal: 1, unit: "", step: 1 },
    { name: "Push-ups", goal: 100, unit: "reps", step: 10 },
    { name: "V-crunches", goal: 100, unit: "reps", step: 10 },
    { name: "Squats", goal: 100, unit: "reps", step: 10 },
  ];
  const move = (counts?: number[]) =>
    quest({ ...newQuest({ ...STARTERS[0], parts }, 1, "2026-12-01", now, "q1"), recent: counts ? [{ date: today, progress: 0, goal: 4, parts: counts }] : [] });

  it("counts its parts as its goal, with no unit of its own", () => {
    const q = move();
    expect([q.goal, q.unit, q.step, q.parts?.length]).toEqual([4, "", 1, 4]);
    expect(fieldsError(q)).toBeNull();
  });

  it("is as far as its parts that reached their goal, and says what's left", () => {
    const q = move([1, 140, 40]);
    expect(dayOf(q, today)).toEqual({ date: today, progress: 2, goal: 4, parts: [1, 140, 40, 0] });
    expect(isCleared(q, today)).toBe(false);
    expect(partsLeft(q, today)).toBe("V-crunches 60 · Squats 100");
    expect(partsLeft(move(), today)).toBe("Workout or 20-minute walk · Push-ups 100 · V-crunches 100 · Squats 100");
    expect(isCleared(move([1, 100, 100, 100]), today)).toBe(true);
  });

  it("a tap ticks or unticks a tick part, and steps a counted one, past its goal too", () => {
    expect([partTap(parts[0], 0), partTap(parts[0], 1)]).toEqual([1, 0]);
    expect([partTap(parts[1], 95), partTap(parts[1], 5, -1)]).toEqual([105, 0]);
  });

  it("sends each part's count, and shows it before coreban has it", () => {
    const q = move();
    const i = questDayItem(made(), q, today, tally(parts, [1, 100, 0, 0]), [1, 100, 0, 0]);
    expect(i.body).toMatchObject({ progress: 2, parts: [1, 100, 0, 0] });
    const shown = withQueuedQuests([q], [i])![0];
    expect(dayOf(shown, today).progress).toBe(2);
    expect(countsOn(shown, today)).toEqual([1, 100, 0, 0]);
  });

  it("creates with its parts, and an edit to a part sends the parts with the goal", () => {
    const q = move();
    expect(questCreateItem(made(), q).body).toMatchObject({ goal: 4, parts });
    const fewer = parts.slice(1).map((p) => ({ ...p, goal: 50 }));
    expect(changesOf(q, { ...q, parts: fewer })).toEqual({ goal: 3, unit: "", step: 1, parts: fewer });
    expect(changesOf(q, { ...q, parts: parts.map((p) => ({ ...p, name: ` ${p.name} ` })) })).toEqual({});
    expect(questCreateItem(made(), quest()).body).not.toHaveProperty("parts");
  });

  it("refuses a nameless part, a step past its amount, and more than six", () => {
    const base = { ...STARTERS[0] };
    expect(fieldsError({ ...base, parts: [{ ...parts[1], name: " " }] })).toMatch(/name/);
    expect(fieldsError({ ...base, parts: [{ ...parts[1], step: 200 }] })).toMatch(/Push-ups/);
    expect(fieldsError({ ...base, parts: Array(7).fill(parts[0]) })).toMatch(/6 parts/);
  });
});

describe("a link in a quest's note (coregateway#224)", () => {
  it("is the guide, and the note reads without it", () => {
    const note = "10 minutes of guided non-sleep deep relaxation: https://youtu.be/AKGrmY8OSHM";
    expect(linkOf(note)).toBe("https://youtu.be/AKGrmY8OSHM");
    expect(noteText(note)).toBe("10 minutes of guided non-sleep deep relaxation");
    expect(linkOf("Guide (https://example.com/a?b=1).")).toBe("https://example.com/a?b=1");
    expect(noteText("https://youtu.be/x")).toBe("");
    expect([linkOf("No link here"), noteText("No link here")]).toEqual([null, "No link here"]);
  });
});
