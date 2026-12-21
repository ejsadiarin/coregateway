import { describe, expect, it } from "vitest";
import { withAlertDefaults } from "./kanban";

describe("withAlertDefaults", () => {
  it("gives a copy from an older Core the quests it lacks (coregateway#235)", () => {
    expect(withAlertDefaults({ reminders: "high", quiet_hours: { on: true, start: "22:00", end: "06:00" }, core_url: null })).toEqual({
      reminders: "high",
      quests: { level: "emergency", morning: "07:00", evening: "20:00" },
      quiet_hours: { on: true, start: "22:00", end: "06:00" },
      core_url: null,
    });
  });

  it("keeps whole settings as they are, and survives nothing at all", () => {
    const whole = {
      reminders: "normal" as const,
      quests: { level: "silent" as const, morning: "06:30", evening: "21:00" },
      quiet_hours: { on: false, start: "23:00", end: "07:00" },
      core_url: "https://core.example",
    };
    expect(withAlertDefaults(whole)).toEqual(whole);
    expect(withAlertDefaults(undefined).quests.level).toBe("emergency");
  });
});
