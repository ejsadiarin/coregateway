import { describe, expect, it } from "vitest";
import {
  EXTRAS, STARTERS, afterTap, changesOf, daysText, fieldsError, isCleared, newQuest, positionBetween, questCreateItem,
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
