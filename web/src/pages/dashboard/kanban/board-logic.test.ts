import { describe, expect, it } from "vitest";

import { initialView, labelColor, progressOf, progressText, timeAgo } from "./board-logic";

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
