import { describe, expect, it } from "vitest";

import { defaultBoardOf, defaultFirst, initialView, labelColor, progressOf, progressText, timeAgo } from "./board-logic";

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
    expect(labelColor("Infra")).toBe(labelColor("infra"));
    expect(labelColor("infra")).toMatch(/^var\(--chart-[1-5]\)$/);
  });

  it("gives urgent labels the danger colour", () => {
    expect(labelColor("URGENT")).toBe("var(--destructive)");
    expect(labelColor(" High priority ")).toBe("var(--destructive)");
    expect(labelColor("urgently")).toMatch(/^var\(--chart-[1-5]\)$/);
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
