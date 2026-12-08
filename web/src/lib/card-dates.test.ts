import { describe, expect, it } from "vitest";
import { datesOf, dueOf, editorDueOf } from "@/lib/card-dates";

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
    expect(editorDueOf({ due: "2026-12-19", time: "", start: "2026-12-17" })).toEqual({ kind: "date", value: "2026-12-19" });
    expect(editorDueOf({ due: "2026-12-19", time: "08:00", start: null })).toEqual({ kind: "at", value: "2026-12-19T08:00" });
  });
});
