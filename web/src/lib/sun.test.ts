import { describe, expect, it } from "vitest";
import { dayLineOf, lengthText, sunOf } from "./sun";

const clock = (d: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
const near = (d: Date, timeZone: string, hhmm: string) => {
  const [h, m] = clock(d, timeZone).split(":").map(Number);
  const [wh, wm] = hhmm.split(":").map(Number);
  return Math.abs(h * 60 + m - (wh * 60 + wm));
};

describe("sunrise and sunset", () => {
  // Published times (timeanddate.com), to within two minutes.
  it("matches the almanac", () => {
    const manila = sunOf("2026-12-18", 14.5995, 120.9842)!;
    expect(near(manila.rise, "Asia/Manila", "06:16")).toBeLessThanOrEqual(2);
    expect(near(manila.set, "Asia/Manila", "17:29")).toBeLessThanOrEqual(2);
    const london = sunOf("2026-06-21", 51.5072, -0.1276)!;
    expect(near(london.rise, "Europe/London", "04:43")).toBeLessThanOrEqual(2);
    expect(near(london.set, "Europe/London", "21:21")).toBeLessThanOrEqual(2);
  });

  it("has none when the sun stays up or down", () => {
    expect(sunOf("2026-06-21", 78.2, 15.6)).toBeNull();
    expect(sunOf("2026-12-21", 78.2, 15.6)).toBeNull();
  });
});

describe("the day line", () => {
  const today = { rise: new Date("2026-12-18T06:20:00+08:00"), set: new Date("2026-12-18T17:30:00+08:00") };
  const tomorrow = { rise: new Date("2026-12-19T06:21:00+08:00"), set: new Date("2026-12-19T17:31:00+08:00") };
  const at = (hhmm: string, day = "2026-12-18") => dayLineOf(new Date(`${day}T${hhmm}:00+08:00`), today, tomorrow);

  it("says what comes next", () => {
    expect(at("05:05")).toEqual({ through: null, caption: "Sunrise in 1h 15m" });
    expect(at("06:50").caption).toBe("Golden hour, 30m more");
    expect(at("12:00").caption).toBe("Sunset in 5h 30m");
    expect(at("16:52").caption).toBe("Golden hour · sunset in 38m");
    expect(at("19:00")).toEqual({ through: null, caption: "Sunrise in 11h 21m" });
  });

  it("follows the sun through the day", () => {
    expect(at("06:20").through).toBe(0);
    expect(at("11:55").through).toBeCloseTo(0.5, 2);
  });

  it("reads lengths", () => {
    expect([30_000, 45 * 60_000, 2 * 3_600_000, 134 * 60_000].map(lengthText)).toEqual(["1m", "45m", "2h", "2h 14m"]);
  });
});
