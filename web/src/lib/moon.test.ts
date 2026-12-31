import { describe, expect, it } from "vitest";
import { brightLimbAt, midnightIn, moonLightAt, moonLookAt, moonOf, moonShown, moonWords, nextPhase, phaseName } from "./moon";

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

describe("the moon as it looks from a place (coregateway#301)", () => {
  const MANILA = [14.6042, 120.9822] as const;
  const at = (clock: string) => new Date(`2027-01-01T${clock}:00+08:00`);

  it("finds the lit side as Meeus's example 48.a does", () => {
    // 12 April 1992, 0h: 285.0 degrees round from north by east.
    expect((brightLimbAt(new Date("1992-04-12T00:00Z")) + 360) % 360).toBeCloseTo(285, 0);
  });

  it("rises over Manila red and lit from below, and turns pale", () => {
    const low = moonLookAt(at("01:30"), ...MANILA);
    expect(low.lit).toBeCloseTo(0.4, 1);
    expect(low.altitude).toBeGreaterThan(8);
    expect(low.altitude).toBeLessThan(14);
    expect(Math.abs(low.facing - 180)).toBeLessThan(8);
    expect(low.red).toBeGreaterThan(0.5);
    expect(moonLookAt(at("03:00"), ...MANILA).red).toBe(0);
    expect(moonWords(at("01:30"), ...MANILA, "Asia/Manila")).toBe(
      "Low and red in the east, lit from below. It turns pale as it climbs, by about 3:00 AM.",
    );
  });

  it("is red high up too, through haze", () => {
    expect(moonLookAt(at("04:00"), ...MANILA).red).toBe(0);
    expect(moonLookAt(at("04:00"), ...MANILA, 0.6).red).toBeCloseTo(0.6);
    expect(moonWords(at("04:00"), ...MANILA, "Asia/Manila", 0.6)).toMatch(/^Up and red in the \S+, lit from .+\. Haze in the air reddens it\.$/);
    expect(moonLookAt(at("11:45"), ...MANILA, 0.6).red).toBe(0);
    // A trace of it isn't worth saying.
    expect(moonWords(at("01:30"), ...MANILA, "Asia/Manila", 0.05)).toContain("turns pale");
  });

  it("stays pale by day, however low", () => {
    const low = moonLookAt(at("11:45"), ...MANILA);
    expect(low.up).toBe(true);
    expect(low.altitude).toBeLessThan(14);
    expect(low.red).toBe(0);
    expect(moonWords(at("11:45"), ...MANILA)).toMatch(/^Low in the west, lit from \S.*\.$/);
  });

  it("is lit from the right in the north and the left in the south, a young moon high in the evening", () => {
    const evening = new Date("2024-01-18T18:00Z");
    const [north, south] = [moonLookAt(evening, 51.5, 0), moonLookAt(evening, -51.5, 0)];
    expect(Math.abs(north.facing - 90)).toBeLessThan(50);
    expect(Math.abs(south.facing - 270)).toBeLessThan(50);
  });

  it("is drawn pale while it is down, facing as it will rise", () => {
    const down = moonShown(at("00:00"), ...MANILA);
    expect(down.up).toBe(false);
    expect(down.red).toBe(0);
    expect(Math.abs(down.facing - 180)).toBeLessThan(12);
    expect(moonWords(at("00:00"), ...MANILA)).toBe("It will rise red in the east, lit from below.");
  });
});

describe("midnightIn", () => {
  it("starts the day in the zone", () => {
    expect(midnightIn("2026-12-18", "Asia/Manila").toISOString()).toBe("2026-12-17T16:00:00.000Z");
    expect(midnightIn("2026-03-29", "Europe/London").toISOString()).toBe("2026-03-29T00:00:00.000Z");
    expect(midnightIn("2026-06-21", "Europe/London").toISOString()).toBe("2026-06-20T23:00:00.000Z");
  });
});
