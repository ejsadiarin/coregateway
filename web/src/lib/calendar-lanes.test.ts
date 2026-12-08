import { describe, expect, it } from "vitest";
import { hiddenPerDay, layoutWeek } from "@/lib/calendar-lanes";

// The week of Mon 14 – Sun 20 Dec 2026.
const week = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"];
const item = (id: string, start: string, end = start) => ({ id, start, end });

describe("layoutWeek", () => {
  it("lays a span across its days as one segment", () => {
    const [s] = layoutWeek(week, [item("elyu", "2026-12-17", "2026-12-19")]);
    expect(s).toMatchObject({ col: 3, span: 3, lane: 0, startsHere: true, endsHere: true });
  });

  it("cuts a span to the row and says it carries on", () => {
    const [s] = layoutWeek(week, [item("trip", "2026-12-12", "2026-12-22")]);
    expect(s).toMatchObject({ col: 0, span: 7, startsHere: false, endsHere: false });
  });

  it("leaves out what isn't in the row", () => {
    expect(layoutWeek(week, [item("a", "2026-12-01"), item("b", "2026-12-21", "2026-12-25")])).toEqual([]);
  });

  it("puts longer spans in the lower lanes and fills around them", () => {
    const segs = layoutWeek(week, [
      item("one", "2026-12-17"),
      item("span", "2026-12-17", "2026-12-19"),
      item("before", "2026-12-15"),
      item("after", "2026-12-18"),
    ]);
    const lane = (id: string) => segs.find((s) => s.item.id === id)!.lane;
    expect(lane("span")).toBe(0);
    expect(lane("one")).toBe(1);
    expect(lane("before")).toBe(0);
    expect(lane("after")).toBe(1);
  });

  it("skips a month's padding", () => {
    const row = [null, null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"];
    const [s] = layoutWeek(row, [item("x", "2026-11-28", "2026-12-02")]);
    expect(s).toMatchObject({ col: 2, span: 2, startsHere: false, endsHere: true });
  });
});

describe("hiddenPerDay", () => {
  it("counts what a lane limit leaves out on each day", () => {
    const segs = layoutWeek(week, [
      item("a", "2026-12-14", "2026-12-15"),
      item("b", "2026-12-14"),
      item("c", "2026-12-14", "2026-12-16"),
    ]);
    expect(hiddenPerDay(segs, 7, 2)).toEqual([1, 0, 0, 0, 0, 0, 0]);
  });
});
