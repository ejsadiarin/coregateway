import { describe, expect, it } from "vitest";
import { covered, eclipseNow, nextEclipses } from "./eclipse";

const MANILA = { name: "Manila", latitude: 14.6042, longitude: 120.9822 };
const LUXOR = { name: "Luxor", latitude: 25.7, longitude: 32.6 };
const at = (iso: string) => new Date(iso).getTime();

describe("eclipses (coregateway#302)", () => {
  it("knows how much one disc hides of another", () => {
    expect(covered(2.1, 1)).toBe(0);
    expect(covered(0, 1.05)).toBe(1);
    expect(covered(0, 0.9)).toBeCloseTo(0.81);
    expect(covered(1, 1)).toBeCloseTo(0.391, 3);
  });

  // NASA: greatest at 10:06:50 UT, near Luxor, where it is total for 6 min.
  it("has the total eclipse of 2 August 2027 over Luxor", () => {
    const here = eclipseNow(at("2027-08-02T10:05Z"), LUXOR, "Africa/Cairo")!;
    expect(here.here!.amount).toBe(1);
    expect(here.text).toMatch(/^Solar eclipse here now: total, until 2:\d\d PM$/);
    expect(eclipseNow(at("2027-08-02T09:30Z"), LUXOR)!.here!.amount).toBeLessThan(1);
    // The sun is down in Manila by the time it is total in Egypt.
    expect(eclipseNow(at("2027-08-02T10:05Z"), MANILA)).toMatchObject({ body: "sun", here: null, text: "Solar eclipse now, total over Luxor" });
    expect(eclipseNow(at("2027-08-02T10:05Z"), null)!.here).toBeNull();
  });

  it("has the total eclipse of 22 July 2028 over Sydney, a small bite of it from Manila", () => {
    expect(eclipseNow(at("2028-07-22T04:01Z"), MANILA)!.text).toBe("Solar eclipse now, total over Sydney");
    const bite = eclipseNow(at("2028-07-22T02:07Z"), MANILA, "Asia/Manila")!;
    expect(bite.here!.amount).toBeCloseTo(0.13, 1);
    expect(bite.text).toMatch(/^Solar eclipse here now: 1\d% covered, until 11:0\d AM$/);
  });

  it("has the moon wholly in shadow over Manila as 2029 begins", () => {
    const total = eclipseNow(at("2028-12-31T16:52Z"), MANILA, "Asia/Manila")!;
    expect(total).toMatchObject({ body: "moon" });
    expect(total.here!.amount).toBe(1);
    // NASA: the partial eclipse ends at 18:36 UT.
    expect(total.text).toMatch(/^Lunar eclipse here now: total, until 2:3[5-8] AM$/);
    expect(eclipseNow(at("2028-12-31T16:52Z"), { name: "Lima", latitude: -12, longitude: -77 })!).toMatchObject({ here: null, text: expect.stringMatching(/^Lunar eclipse now, total, seen from /) });
  });

  it("says nothing on other days, or in the hours around one", () => {
    expect(eclipseNow(at("2027-01-01T00:00Z"), MANILA)).toBeNull();
    expect(eclipseNow(at("2027-08-02T06:50Z"), MANILA)).toBeNull();
    expect(eclipseNow(at("2027-08-02T13:20Z"), MANILA)).toBeNull();
    // Penumbral.
    expect(eclipseNow(at("2027-02-20T23:12Z"), MANILA)).toBeNull();
  });

  it("lists the next of each, and whether the city sees it", () => {
    const next = nextEclipses(at("2027-01-01T00:00Z"), MANILA, "Asia/Manila");
    expect(next.map((e) => e.body)).toEqual(["sun", "moon"]);
    expect(nextEclipses(at("2027-03-01T00:00Z"), MANILA, "Asia/Manila")[0].text).toBe("Solar eclipse, 2 Aug 2027: total from Luxor, not seen from Manila");
    expect(nextEclipses(at("2028-07-10T00:00Z"), MANILA, "Asia/Manila")[0].text).toMatch(/^Solar eclipse, 22 Jul 2028: 13% covered from Manila, most at about 10:0\d AM$/);
    expect(next[0].text).toMatch(/^Solar eclipse, 6 Feb 2027: a ring of sun from .+, not seen from Manila$/);
  });
});
