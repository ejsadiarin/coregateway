import { describe, expect, it } from "vitest";
import { listBoards, shortAgo } from "@/pages/dashboard/draw/board-list";

const now = new Date("2026-12-01T12:00:00Z");
const ago = (ms: number) => new Date(now.getTime() - ms);
const MIN = 60_000;

describe("shortAgo", () => {
  it("says now under a minute", () => {
    expect(shortAgo(ago(20_000), now)).toBe("now");
  });

  it("counts minutes, hours and days", () => {
    expect(shortAgo(ago(2 * MIN), now)).toBe("2m ago");
    expect(shortAgo(ago(3 * 60 * MIN), now)).toBe("3h ago");
    expect(shortAgo(ago(4 * 24 * 60 * MIN), now)).toBe("4d ago");
  });

  it("gives the date past a week, with the year only when it differs", () => {
    expect(shortAgo(new Date("2026-11-03T12:00:00Z"), now)).toBe("Nov 3");
    expect(shortAgo(new Date("2025-07-14T12:00:00Z"), now)).toBe("Jul 14, 2025");
  });

  it("reads a time from the future (a clock ahead) as now", () => {
    expect(shortAgo(new Date(now.getTime() + 5 * MIN), now)).toBe("now");
  });
});

describe("listBoards", () => {
  const boards = [
    { id: "1", title: "Weekend trip", updated_at: "2026-11-30T10:00:00Z" },
    { id: "2", title: "API gateway", updated_at: "2026-12-01T09:00:00Z" },
    { id: "3", title: "Gateway notes", updated_at: "2026-11-01T09:00:00Z" },
  ];
  const ids = (list: { id: string }[]) => list.map((b) => b.id);

  it("sorts by last edited, newest first, by default", () => {
    expect(ids(listBoards(boards, { query: "", sort: "edited" }))).toEqual(["2", "1", "3"]);
  });

  it("sorts by title A to Z, ignoring case", () => {
    expect(ids(listBoards(boards, { query: "", sort: "title" }))).toEqual(["2", "3", "1"]);
  });

  it("filters by every word of the search, ignoring case and order", () => {
    expect(ids(listBoards(boards, { query: "GATEWAY", sort: "edited" }))).toEqual(["2", "3"]);
    expect(ids(listBoards(boards, { query: "notes gate", sort: "edited" }))).toEqual(["3"]);
    expect(ids(listBoards(boards, { query: "  ", sort: "edited" }))).toEqual(["2", "1", "3"]);
    expect(listBoards(boards, { query: "nothing", sort: "edited" })).toEqual([]);
  });
});
