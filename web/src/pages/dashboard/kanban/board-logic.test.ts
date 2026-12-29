import { describe, expect, it } from "vitest";
import type { KanbanCard } from "@/types/kanban";

import { autoLabelColor, defaultBoardOf, isAlarmLabel, defaultFirst, initialView, openBlockers, opensDefault, waitsFor, labelColor, progressOf, progressText, timeAgo } from "./board-logic";

describe("progressOf", () => {
  it("counts done and in progress among the cards", () => {
    const cards = [{ status: "done" }, { status: "in_progress" }, { status: "todo" }, { status: "done" }] as const;
    expect(progressOf([...cards])).toEqual({ done: 2, inProgress: 1, total: 4 });
  });
});

describe("progressText", () => {
  it("says done of total with a rounded percentage", () => {
    expect(progressText(3, 8)).toBe("3 of 8 done · 38%");
    expect(progressText(0, 0)).toBe("No cards");
  });
});

describe("timeAgo", () => {
  const now = new Date("2026-12-03T12:00:00Z");

  it("says how long ago in words, or short for a dense row", () => {
    expect(timeAgo("2026-12-03T11:55:00Z", now)).toBe("5 minutes ago");
    expect(timeAgo("2026-12-03T11:00:00Z", now)).toBe("1 hour ago");
    expect(timeAgo("2026-12-01T12:00:00Z", now, true)).toBe("2d");
    expect(timeAgo("2026-09-01T12:00:00Z", now, true)).toBe("3mo");
  });

  it("is empty for a time it can't read", () => {
    expect(timeAgo("", now)).toBe("");
    expect(timeAgo("not a time", now)).toBe("");
  });
});

describe("labelColor", () => {
  it("gives a label the same colour whatever its case", () => {
    expect(autoLabelColor("Infra")).toBe(autoLabelColor("infra"));
    expect(autoLabelColor("infra")).toMatch(/^var\(--chart-[1-5]\)$/);
  });

  it("suggests the danger colour for urgent labels", () => {
    expect(autoLabelColor("URGENT")).toBe("var(--destructive)");
    expect(autoLabelColor(" High priority ")).toBe("var(--destructive)");
    expect(autoLabelColor("urgently")).toMatch(/^var\(--chart-[1-5]\)$/);
  });

  it("takes the colour its owner picked over the automatic one", () => {
    expect(labelColor({ name: "URGENT", color: "chart-2" })).toBe("var(--chart-2)");
    expect(labelColor({ name: "URGENT", color: null })).toBe("var(--destructive)");
    expect(labelColor({ name: "infra", color: "neutral" })).toBe("var(--muted-foreground)");
    expect(labelColor({ name: "infra", color: "purple" })).toBe("var(--label-purple)");
  });
});

describe("initialView", () => {
  it("opens phones in the List view and wider screens in the Board view", () => {
    expect(initialView(null, true)).toBe("list");
    expect(initialView(null, false)).toBe("board");
  });

  it("keeps a view the user picked on any screen", () => {
    expect(initialView("board", true)).toBe("board");
    expect(initialView("list", false)).toBe("list");
  });
});

describe("defaultBoardOf", () => {
  it("is the board marked default", () => {
    expect(defaultBoardOf([{ id: "a" }, { id: "b", default: true }])?.id).toBe("b");
  });
  it("is the only board when there is just one", () => {
    expect(defaultBoardOf([{ id: "a" }])?.id).toBe("a");
  });
  it("is none among several with none marked", () => {
    expect(defaultBoardOf([{ id: "a" }, { id: "b" }])).toBeUndefined();
    expect(defaultBoardOf([])).toBeUndefined();
  });
});

describe("defaultFirst", () => {
  it("puts the default board on top, keeping the rest in order", () => {
    const boards = [{ id: "a" }, { id: "b" }, { id: "c", default: true }];
    expect(defaultFirst(boards).map((b) => b.id)).toEqual(["c", "a", "b"]);
  });
  it("keeps the order when no board is the default", () => {
    expect(defaultFirst([{ id: "a" }, { id: "b" }]).map((b) => b.id)).toEqual(["a", "b"]);
  });
});

describe("initialView calendar", () => {
  it("keeps a saved Calendar view", () => {
    expect(initialView("calendar", true)).toBe("calendar");
  });
});

describe("opensDefault", () => {
  const boards = [{ id: "a" }, { id: "q", default: true }];
  it("opens the default board when turned on", () => {
    expect(opensDefault(true, null, boards)).toBe("q");
  });
  it("stays on the list when off, asked for, or with no default", () => {
    expect(opensDefault(false, null, boards)).toBeNull();
    expect(opensDefault(true, { allBoards: true }, boards)).toBeNull();
    expect(opensDefault(true, null, [{ id: "a" }, { id: "b" }])).toBeNull();
    expect(opensDefault(true, null, undefined)).toBeNull();
  });
});

describe("dependencies", () => {
  const link = (id: string, status: "todo" | "done" = "todo", archived = false) => ({ id, title: id, status, archived });
  const card = (id: string, blockedBy: ReturnType<typeof link>[] = [], status = "todo") =>
    ({ id, status, blocked_by: blockedBy }) as unknown as KanbanCard;

  it("counts only the blockers still in the way", () => {
    expect(openBlockers(card("x", [link("a"), link("b", "done"), link("c", "todo", true)])).map((b) => b.id)).toEqual(["a"]);
    expect(openBlockers(card("x", [link("a")], "done"))).toEqual([]);
  });

  it("follows a chain, and only one way", () => {
    const cards = [card("a"), card("b", [link("a")]), card("c", [link("b")])];
    expect(waitsFor("c", "a", cards)).toBe(true);
    expect(waitsFor("a", "c", cards)).toBe(false);
  });
});

describe("isAlarmLabel", () => {
  it("is an urgent-like name with no colour picked, or the red swatch", () => {
    expect(isAlarmLabel({ name: "URGENT", color: null })).toBe(true);
    expect(isAlarmLabel({ name: " blocker ", color: null })).toBe(true);
    expect(isAlarmLabel({ name: "Bills", color: "danger" })).toBe(true);
    expect(isAlarmLabel({ name: "docs", color: null })).toBe(false);
    // A colour picked by hand wins over the name.
    expect(isAlarmLabel({ name: "urgent", color: "blue" })).toBe(false);
  });
});
