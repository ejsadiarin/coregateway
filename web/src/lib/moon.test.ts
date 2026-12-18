import { describe, expect, it } from "vitest";
import { midnightIn, moonLightAt, moonOf, nextPhase, phaseName } from "./moon";

const hours = (a: Date, b: Date) => Math.abs(a.getTime() - b.getTime()) / 3_600_000;
const clock = (d: Date, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);

describe("the moon's phases", () => {
  // Published times (USNO), to within the few hours a low-precision model
  // allows.
  it("finds the next full and new moons", () => {
    expect(hours(nextPhase(new Date("2024-01-12T00:00Z"), 0.5), new Date("2024-01-25T17:54Z"))).toBeLessThan(1.5);
    expect(hours(nextPhase(new Date("2024-01-01T00:00Z"), 0), new Date("2024-01-11T11:57Z"))).toBeLessThan(1.5);
    expect(hours(nextPhase(new Date("2024-12-01T00:00Z"), 0.5), new Date("2024-12-15T09:02Z"))).toBeLessThan(1.5);
  });

  it("is lit and named as it should be", () => {
    const full = moonLightAt(new Date("2024-01-25T17:54Z"));
    expect(full.lit).toBeGreaterThan(0.98);
    expect(phaseName(full.phase)).toBe("Full moon");
    const fresh = moonLightAt(new Date("2024-01-11T11:57Z"));
    expect(fresh.lit).toBeLessThan(0.02);
    expect(phaseName(fresh.phase)).toBe("New moon");
    expect(phaseName(moonLightAt(new Date("2024-01-18T03:53Z")).phase)).toBe("First quarter");
    expect(phaseName(moonLightAt(new Date("2024-02-02T23:18Z")).phase)).toBe("Last quarter");
  });
});

describe("moonrise and moonset", () => {
  it("rises at about sunset on the day of a full moon, and sets about sunrise", () => {
    const day = moonOf(midnightIn("2024-01-25", "Asia/Manila"), 14.6, 121);
    expect(clock(day.rise!, "Asia/Manila") >= "16:30" && clock(day.rise!, "Asia/Manila") <= "19:00").toBe(true);
    expect(clock(day.set!, "Asia/Manila") >= "05:00" && clock(day.set!, "Asia/Manila") <= "08:00").toBe(true);
  });

  it("rises later each day, by most of an hour", () => {
    const a = moonOf(midnightIn("2024-01-20", "Asia/Manila"), 14.6, 121).rise!;
    const b = moonOf(midnightIn("2024-01-21", "Asia/Manila"), 14.6, 121).rise!;
    const later = (b.getTime() - a.getTime()) / 60_000 - 1440;
    expect(later).toBeGreaterThan(20);
    expect(later).toBeLessThan(80);
  });
});

describe("midnightIn", () => {
  it("starts the day in the zone", () => {
    expect(midnightIn("2026-12-18", "Asia/Manila").toISOString()).toBe("2026-12-17T16:00:00.000Z");
    expect(midnightIn("2026-03-29", "Europe/London").toISOString()).toBe("2026-03-29T00:00:00.000Z");
    expect(midnightIn("2026-06-21", "Europe/London").toISOString()).toBe("2026-06-20T23:00:00.000Z");
  });
});
