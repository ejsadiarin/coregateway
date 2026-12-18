import { describe, expect, it } from "vitest";
import { datesOf, dueOf, editorDueOf, summary } from "@/lib/card-dates";

describe("card dates", () => {
  it("reads a due and writes it back the same", () => {
    for (const due of [
      { date: "2026-12-19" },
      { date: "2026-12-19", start: "2026-12-17" },
      { at: "2026-12-19T09:30", start: "2026-12-17" },
    ]) {
      expect(dueOf(datesOf(due))).toEqual(due);
    }
    expect(datesOf({ at: "2026-12-19T09:30:00+08:00" })).toEqual({ due: "2026-12-19", time: "09:30", start: null });
    expect(datesOf(null)).toBeNull();
  });

  it("drops a range that starts on its due's day", () => {
    expect(dueOf({ due: "2026-12-19", time: "", start: "2026-12-19" })).toEqual({ date: "2026-12-19" });
  });

  it("gives the reminder pickers a day or a moment", () => {
    expect(editorDueOf({ due: "2026-12-19", time: "", start: "2026-12-17" })).toEqual({
      kind: "date",
      value: "2026-12-19",
      start: "2026-12-17",
    });
    expect(editorDueOf({ due: "2026-12-19", time: "", start: "2026-12-19" })).toEqual({ kind: "date", value: "2026-12-19" });
    expect(editorDueOf({ due: "2026-12-19", time: "08:00", start: null })).toEqual({ kind: "at", value: "2026-12-19T08:00" });
  });
});

describe("summary", () => {
  const today = "2026-12-09";
  it("says a due by how far off it is", () => {
    expect(summary({ due: "2026-12-09", time: "", start: null }, today)).toBe("Due today, Wed 9 Dec");
    expect(summary({ due: "2026-12-10", time: "09:00", start: null }, today)).toBe("Due tomorrow, Thu 10 Dec at 9:00 AM");
    expect(summary({ due: "2026-12-16", time: "", start: null }, today)).toBe("Due in 7 days, Wed 16 Dec");
  });

  it("says a range by its days and how many", () => {
    expect(summary({ due: "2026-12-19", time: "", start: "2026-12-17" }, today)).toBe("Thu 17 Dec – Sat 19 Dec · 3 days");
  });
});
