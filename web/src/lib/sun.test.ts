import { describe, expect, it } from "vitest";
import { TWILIGHT, dayLineOf, daylightChange, lengthText, sunMoments, sunOf } from "./sun";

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

  it("finds first and last light, half an hour or so either side", () => {
    const manila = sunOf("2026-12-18", 14.5995, 120.9842, TWILIGHT)!;
    expect(near(manila.rise, "Asia/Manila", "05:53")).toBeLessThanOrEqual(3);
    expect(near(manila.set, "Asia/Manila", "17:52")).toBeLessThanOrEqual(3);
    const london = sunOf("2026-06-21", 51.5072, -0.1276, TWILIGHT)!;
    expect(near(london.rise, "Europe/London", "03:57")).toBeLessThanOrEqual(3);
    expect(near(london.set, "Europe/London", "22:07")).toBeLessThanOrEqual(3);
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
    expect(at("19:00")).toMatchObject({ through: null, caption: "Sunrise in 11h 21m" });
  });

  it("follows the night from the last sunset to the next sunrise (coregateway#226)", () => {
    const yesterday = { rise: new Date("2026-12-17T06:19:00+08:00"), set: new Date("2026-12-17T17:30:00+08:00") };
    const evening = dayLineOf(new Date("2026-12-18T23:55:30+08:00"), today, tomorrow, yesterday);
    expect(evening.night?.from).toEqual(today.set);
    expect(evening.night?.to).toEqual(tomorrow.rise);
    expect(evening.night?.through).toBeCloseTo(0.5, 2);
    const early = dayLineOf(new Date("2026-12-18T05:05:00+08:00"), today, tomorrow, yesterday);
    expect(early.night?.from).toEqual(yesterday.set);
    expect(early.night?.through).toBeCloseTo(0.9, 1);
    // Without the day before, the early night has no start.
    expect(at("05:05").night).toBeUndefined();
    expect(at("12:00").night).toBeUndefined();
  });

  it("follows the sun through the day", () => {
    expect(at("06:20").through).toBe(0);
    expect(at("11:55").through).toBeCloseTo(0.5, 2);
  });

  it("reads lengths", () => {
    expect([30_000, 45 * 60_000, 2 * 3_600_000, 134 * 60_000].map(lengthText)).toEqual(["1m", "45m", "2h", "2h 14m"]);
  });
});

describe("the sun's day", () => {
  const day = { rise: new Date("2026-12-18T06:16:00+08:00"), set: new Date("2026-12-18T17:29:00+08:00") };
  const light = { rise: new Date("2026-12-18T05:53:00+08:00"), set: new Date("2026-12-18T17:52:00+08:00") };

  it("lists first light to last light, in order", () => {
    const rows = sunMoments(day, light);
    expect(rows.map((r) => r.name)).toEqual(["First light", "Sunrise", "Golden hour", "Golden hour", "Sunset", "Last light"]);
    expect(rows[2].until).toEqual(new Date("2026-12-18T07:16:00+08:00"));
    expect(rows[3].at).toEqual(new Date("2026-12-18T16:29:00+08:00"));
    expect(sunMoments(day, null)).toHaveLength(4);
  });

  it("says how the daylight changed since yesterday", () => {
    const less = (s: number) => ({ rise: day.rise, set: new Date(day.set.getTime() - s * 1000) });
    expect(daylightChange(day, less(-18))).toBe("18s shorter than yesterday");
    expect(daylightChange(day, less(150))).toBe("3m longer than yesterday");
    expect(daylightChange(day, day)).toBe("the same as yesterday");
    expect(daylightChange(day, null)).toBeNull();
  });
});
