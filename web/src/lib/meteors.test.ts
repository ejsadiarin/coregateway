import { describe, expect, it } from "vitest";
import { SHOWERS, nextShower, peakNear, rateAt, showerTonight } from "./meteors";

const MANILA = { id: 1, name: "Manila", region: "", latitude: 14.6042, longitude: 120.9822 };
const HOBART = { id: 2, name: "Hobart", region: "", latitude: -42.9, longitude: 147.3 };
const at = (iso: string) => new Date(iso).getTime();
const of = (name: string) => SHOWERS.find((s) => s.name === name)!;

describe("meteor showers (coregateway#303)", () => {
  // The International Meteor Organization's 2027 calendar.
  it.each([
    ["Quadrantids", "2027-01-04T03:25Z"],
    ["Lyrids", "2027-04-23T01:40Z"],
    ["Perseids", "2027-08-13T08:00Z"],
    ["Leonids", "2027-11-18T06:00Z"],
    ["Geminids", "2027-12-14T20:00Z"],
    ["Ursids", "2027-12-23T04:00Z"],
  ])("finds the peak of the %s to the hour", (name, peak) => {
    for (const days of [-40, 0, 40]) expect(Math.abs(peakNear(of(name), at(peak) + days * 86_400_000) - at(peak)) / 3_600_000).toBeLessThan(1);
  });

  it("says when to look, on the best night only", () => {
    const evening = showerTonight(at("2027-01-03T20:00+08:00"), MANILA, "Asia/Manila")!;
    expect(evening.text).toMatch(/^Quadrantid meteors tonight: up to \d+ an hour, best about (4:30|5|5:30) AM$/);
    expect(evening.note).toMatch(/^Quadrantid meteors tonight, best about (4:30|5|5:30) AM$/);
    expect(evening.rate).toBe(0);
    expect(showerTonight(at("2027-01-04T04:00+08:00"), MANILA)!.rate).toBeGreaterThan(3);
    expect(showerTonight(at("2027-01-04T09:00+08:00"), MANILA)).toBeNull();
    expect(showerTonight(at("2027-01-02T20:00+08:00"), MANILA)).toBeNull();
    expect(showerTonight(at("2027-03-10T20:00+08:00"), MANILA)).toBeNull();
  });

  it("says who sees one the city can't", () => {
    expect(showerTonight(at("2027-12-23T20:00+11:00"), HOBART)?.text ?? showerTonight(at("2027-12-22T20:00+11:00"), HOBART)?.text).toBe("Ursid meteors peak tonight, best from the north");
  });

  it("counts fewer by moonlight", () => {
    expect(showerTonight(at("2027-11-17T20:00+08:00"), MANILA)!.text).toBe("Leonid meteors peak tonight, but the moon hides most");
    // The Geminids of 2027 meet a nearly full moon; those of 2026 a young one.
    const [dull, dark] = [rateAt(of("Geminids"), at("2027-12-15T01:00+08:00"), MANILA), rateAt(of("Geminids"), at("2026-12-15T01:00+08:00"), MANILA)];
    expect(dull).toBeGreaterThan(10);
    expect(dull).toBeLessThan(dark * 0.6);
  });

  it("lists the next one worth seeing", () => {
    expect(nextShower(at("2027-01-01T12:00+08:00"), MANILA, "Asia/Manila")).toMatch(/^Meteors, 4 Jan: Quadrantids, up to \d+ an hour from Manila, best about \S+ AM$/);
    expect(nextShower(at("2027-01-03T20:00+08:00"), MANILA, "Asia/Manila")).toMatch(/^Meteors, 2\d Apr: Lyrids/);
    expect(nextShower(at("2027-12-30T12:00+08:00"), MANILA, "Asia/Manila")).toMatch(/Jan: Quadrantids|Apr: Lyrids/);
  });
});
