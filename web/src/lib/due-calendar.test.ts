import { describe, expect, it } from "vitest";
import { byDueDay, dueCards, isLate } from "@/lib/due-calendar";
import type { KanbanCard } from "@/types/kanban";

function card(over: Partial<KanbanCard>): KanbanCard {
  return {
    id: "c",
    board_id: "b",
    column_id: "col",
    status: "todo",
    title: "t",
    description: "",
    labels: [],
    due: null,
    archived_at: null,
    created_at: "",
    updated_at: "",
    ...over,
  };
}

const board = { id: "b", name: "Home" };

describe("dueCards", () => {
  it("keeps dated, unarchived cards with their day and time", () => {
    const got = dueCards([
      {
        board,
        cards: [
          card({ id: "a", due: { date: "2026-12-10" } }),
          card({ id: "b", due: { at: "2026-12-11T17:30:00+08:00" } }),
          card({ id: "c" }),
          card({ id: "d", due: { date: "2026-12-10" }, archived_at: "2026-12-01T00:00:00Z" }),
        ],
      },
    ]);
    expect(got.map((c) => [c.card.id, c.day, c.time])).toEqual([
      ["a", "2026-12-10", null],
      ["b", "2026-12-11", "17:30"],
    ]);
    expect(got[0].board).toBe(board);
  });
});

describe("byDueDay", () => {
  it("orders a day's cards: date-only, then by time, unfinished before Done", () => {
    const cards = dueCards([
      {
        board,
        cards: [
          card({ id: "late", due: { at: "2026-12-10T18:00:00+08:00" } }),
          card({ id: "done", status: "done", due: { date: "2026-12-10" } }),
          card({ id: "early", due: { at: "2026-12-10T09:00:00+08:00" } }),
          card({ id: "doing", status: "in_progress", due: { date: "2026-12-10" } }),
          card({ id: "other", due: { date: "2026-12-12" } }),
        ],
      },
    ]);
    const days = byDueDay(cards);
    expect(days.get("2026-12-10")?.map((c) => c.card.id)).toEqual(["doing", "done", "early", "late"]);
    expect(days.get("2026-12-12")?.map((c) => c.card.id)).toEqual(["other"]);
  });
});

describe("a card with a start", () => {
  it("runs from its start to its due, on every day between", () => {
    const [span, same] = dueCards([
      {
        board,
        cards: [
          card({ id: "trip", due: { date: "2026-12-19", start: "2026-12-17" } }),
          card({ id: "one", due: { at: "2026-12-19T09:00:00+08:00", start: "2026-12-19" } }),
        ],
      },
    ]);
    expect([span.start, span.day]).toEqual(["2026-12-17", "2026-12-19"]);
    expect(same.start).toBe("2026-12-19");
    const days = byDueDay([span]);
    expect([...days.keys()]).toEqual(["2026-12-17", "2026-12-18", "2026-12-19"]);
  });
});

describe("isLate", () => {
  const [dated, timed, done] = dueCards([
    {
      board,
      cards: [
        card({ due: { date: "2026-12-08" } }),
        card({ due: { at: "2026-12-08T09:00:00+08:00" } }),
        card({ status: "done", due: { date: "2026-12-01" } }),
      ],
    },
  ]);
  it("waits for a date-only due's whole day to end", () => {
    expect(isLate(dated, "2026-12-08T23:59")).toBe(false);
    expect(isLate(dated, "2026-12-09T00:00")).toBe(true);
  });
  it("takes a moment due once it passes", () => {
    expect(isLate(timed, "2026-12-08T09:00")).toBe(false);
    expect(isLate(timed, "2026-12-08T09:01")).toBe(true);
  });
  it("never calls a Done card late", () => {
    expect(isLate(done, "2026-12-08T09:00")).toBe(false);
  });
});
