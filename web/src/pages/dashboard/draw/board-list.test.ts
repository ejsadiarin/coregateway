import { describe, expect, it } from "vitest";
import { shortAgo } from "@/pages/dashboard/draw/board-list";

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
