import { describe, expect, it } from "vitest";

import { missingWeekReminders, weekReminders } from "./kanban-weeks";

describe("week reminders", () => {
  it("plans on Monday morning and reviews on Sunday evening", () => {
    expect(weekReminders("Work")).toEqual([
      { message: "Plan your week: Work", schedule: { kind: "weekly", time: "09:00", weekdays: ["MO"] } },
      { message: "Review your week: Work", schedule: { kind: "weekly", time: "18:00", weekdays: ["SU"] } },
    ]);
  });

  it("leaves out the ones the owner already has", () => {
    expect(missingWeekReminders("Work", [{ message: "Plan your week: Work" }]).map((r) => r.message)).toEqual([
      "Review your week: Work",
    ]);
    expect(
      missingWeekReminders("Work", [{ message: "Plan your week: Work" }, { message: "Review your week: Work" }]),
    ).toEqual([]);
    expect(missingWeekReminders("Home", [{ message: "Plan your week: Work" }])).toHaveLength(2);
  });
});
