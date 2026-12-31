// The moon at a place, worked out on the device as sun.ts works out the sun:
// when it rises and sets, how much of it is lit and from which side, how red
// it looks, its phase, and the next full and new moons. Rise and set are found as SunCalc finds them (Vladimir
// Agafonkin, BSD-2-Clause); the moon's place is the low-precision series of
// Meeus's Astronomical Algorithms (its six largest terms), good to a few
// minutes for rise and set and an hour or so for the phases: plenty for a
// glance at the sky.

import { clockText } from "./sun";

const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const J1970 = 2440588;
const J2000 = 2451545;
const TILT = RAD * 23.4397;

export const daysOf = (ms: number) => ms / DAY_MS - 0.5 + J1970 - J2000;
export const rightAscension = (l: number, b: number) => Math.atan2(Math.sin(l) * Math.cos(TILT) - Math.tan(b) * Math.sin(TILT), Math.cos(l));
export const declination = (l: number, b: number) => Math.asin(Math.sin(b) * Math.cos(TILT) + Math.cos(b) * Math.sin(TILT) * Math.sin(l));
export const altitude = (H: number, phi: number, dec: number) => Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(H));
export const siderealTime = (d: number, lw: number) => RAD * (280.16 + 360.9856235 * d) - lw;
const refraction = (h: number) => {
  const a = Math.max(h, 0);
  return 0.0002967 / Math.tan(a + 0.00312536 / (a + 0.08901179));
};

// sunLongitude is the sun's ecliptic longitude (radians).
export function sunLongitude(d: number) {
  const M = RAD * (357.5291 + 0.98560028 * d);
  const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
  return M + C + RAD * 102.9372 + Math.PI;
}

// moonCoords is the moon's place: its ecliptic longitude and latitude, its
// right ascension and declination, and its distance (km).
function moonCoords(d: number) {
  const L = 218.316 + 13.176396 * d;
  const Mm = RAD * (134.963 + 13.064993 * d);
  const Ms = RAD * (357.5291 + 0.98560028 * d);
  const F = RAD * (93.272 + 13.22935 * d);
  const D = RAD * (297.8502 + 12.19074912 * d);
  const l =
    RAD *
    (L +
      6.289 * Math.sin(Mm) +
      1.274 * Math.sin(2 * D - Mm) +
      0.658 * Math.sin(2 * D) +
      0.214 * Math.sin(2 * Mm) -
      0.186 * Math.sin(Ms) -
      0.114 * Math.sin(2 * F));
  const b = RAD * (5.128 * Math.sin(F) + 0.281 * Math.sin(Mm + F) + 0.278 * Math.sin(Mm - F));
  const dist = 385001 - 20905 * Math.cos(Mm) - 3699 * Math.cos(2 * D - Mm) - 2956 * Math.cos(2 * D);
  return { l, ra: rightAscension(l, b), dec: declination(l, b), dist };
}

// moonAltitude is the moon's height over the horizon (radians), refraction
// counted.
function moonAltitude(ms: number, latitude: number, longitude: number): number {
  const d = daysOf(ms);
  const c = moonCoords(d);
  const h = altitude(siderealTime(d, RAD * -longitude) - c.ra, RAD * latitude, c.dec);
  return h + refraction(h);
}

export interface MoonLight {
  // How much of the disc is lit, 0 to 1.
  lit: number;
  // Where it is in its month: 0 new, 0.25 first quarter, 0.5 full, 0.75
  // last quarter, back to 1.
  phase: number;
}

// moonLightAt reads the phase from how far the moon is round from the sun,
// which only ever grows through the month, and the lit share from it.
export function moonLightAt(at: Date): MoonLight {
  const d = daysOf(at.getTime());
  const turn = (moonCoords(d).l - sunLongitude(d)) / (2 * Math.PI);
  const phase = ((turn % 1) + 1) % 1;
  return { lit: (1 - Math.cos(phase * 2 * Math.PI)) / 2, phase };
}

// phaseName names a phase as an almanac does, the quarters and the full and
// new moons taking a day or so either side.
export function phaseName(phase: number): string {
  const p = ((phase % 1) + 1) % 1;
  if (p < 0.033 || p >= 0.967) return "New moon";
  if (p < 0.216) return "Waxing crescent";
  if (p < 0.283) return "First quarter";
  if (p < 0.466) return "Waxing gibbous";
  if (p < 0.533) return "Full moon";
  if (p < 0.716) return "Waning gibbous";
  if (p < 0.783) return "Last quarter";
  return "Waning crescent";
}

// brightLimb is where round the moon's edge the middle of its lit side is,
// counterclockwise from celestial north (radians): Meeus's chapter 48.
function brightLimb(d: number, moon: { ra: number; dec: number }): number {
  const l = sunLongitude(d);
  const [ra, dec] = [rightAscension(l, 0), declination(l, 0)];
  return Math.atan2(Math.cos(dec) * Math.sin(ra - moon.ra), Math.sin(dec) * Math.cos(moon.dec) - Math.cos(dec) * Math.sin(moon.dec) * Math.cos(ra - moon.ra));
}

export const brightLimbAt = (at: Date) => {
  const d = daysOf(at.getTime());
  return brightLimb(d, moonCoords(d)) / RAD;
};

// The moon is up from this height: its upper edge, seen from the ground.
const UP = 0.133;
// Air reddens the moon under this height (degrees).
export const PALE = 28;
const MINUTE = 60_000;

// MoonLook is the moon as it looks from a place (coregateway#301).
export interface MoonLook extends MoonLight {
  up: boolean;
  // Degrees over the horizon, and round from north by east.
  altitude: number;
  azimuth: number;
  // Which way the lit side faces, in degrees clockwise from the top.
  facing: number;
  // How far the air reddens it: 1 on the horizon, 0 from PALE up unless
  // there is haze, by day and when it is down.
  red: number;
}

// moonLookAt reads the moon from a place, haze (hazeOf, weather.ts) adding
// to its red at any height. While it is down it is pale.
export function moonLookAt(at: Date, latitude: number, longitude: number, haze = 0): MoonLook {
  const d = daysOf(at.getTime());
  const phi = RAD * latitude;
  const moon = moonCoords(d);
  const sidereal = siderealTime(d, RAD * -longitude);
  const H = sidereal - moon.ra;
  const height = altitude(H, phi, moon.dec);
  const over = (height + refraction(height)) / RAD;
  // From celestial north round to straight up.
  const parallactic = Math.atan2(Math.sin(H) * Math.cos(phi), Math.sin(phi) * Math.cos(moon.dec) - Math.cos(phi) * Math.sin(moon.dec) * Math.cos(H));
  const azimuth = Math.atan2(Math.sin(H) * Math.cos(phi), Math.cos(H) * Math.sin(phi) * Math.cos(phi) - Math.tan(moon.dec) * Math.cos(phi) * Math.cos(phi)) / RAD + 180;
  const l = sunLongitude(d);
  const sun = altitude(sidereal - rightAscension(l, 0), phi, declination(l, 0)) / RAD;
  const up = over > UP;
  // A low moon washes out to pale as the sun climbs its first few degrees.
  const dark = Math.min(1, Math.max(0, 1 - sun / 6));
  return {
    ...moonLightAt(at),
    up,
    altitude: over,
    azimuth: (azimuth + 360) % 360,
    facing: ((((parallactic - brightLimb(d, moon)) / RAD) % 360) + 360) % 360,
    red: up ? Math.min(1, Math.max(0, 1 - over / PALE) + haze) * dark : 0,
  };
}

// nextRise is when the moon next comes up, to a minute; null when it won't
// within the day or so, far north or south.
function nextRise(from: number, latitude: number, longitude: number): number | null {
  const up = (ms: number) => moonAltitude(ms, latitude, longitude) > UP * RAD;
  const step = 10 * MINUTE;
  let was = up(from);
  for (let t = from + step; t <= from + 26 * HOUR_MS; t += step) {
    const is = up(t);
    if (is && !was) {
      let [a, b] = [t - step, t];
      while (b - a > MINUTE) {
        const mid = (a + b) / 2;
        if (up(mid)) b = mid;
        else a = mid;
      }
      return b;
    }
    was = is;
  }
  return null;
}

// moonShown is the moon as Home draws it, which it does all night: while the
// real one is down, pale, and facing as it will when it next rises.
export function moonShown(at: Date, latitude: number, longitude: number, haze = 0): MoonLook {
  const look = moonLookAt(at, latitude, longitude, haze);
  if (look.up) return look;
  const rise = nextRise(at.getTime(), latitude, longitude);
  return rise === null ? look : { ...look, facing: moonLookAt(new Date(rise), latitude, longitude).facing };
}

const COMPASS = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];
const SIDES = ["above", "the upper right", "the right", "the lower right", "below", "the lower left", "the left", "the upper left"];
const eighth = (degrees: number) => Math.round(degrees / 45) % 8;

// moonWords says how the moon looks from a place: where it is, its colour,
// which side is lit, and when a red one turns pale.
export function moonWords(at: Date, latitude: number, longitude: number, timeZone?: string, haze = 0): string | null {
  const now = at.getTime();
  const read = (ms: number) => moonLookAt(new Date(ms), latitude, longitude, haze);
  const look = read(now);
  if (look.lit < 0.01) return "Too close to the sun to see.";
  // Nearly full, it has no lit side to speak of.
  const side = (l: MoonLook) => (l.lit > 0.97 ? "" : `, lit from ${SIDES[eighth(l.facing)]}`);
  if (!look.up) {
    const rise = nextRise(now, latitude, longitude);
    if (rise === null) return null;
    const then = read(rise);
    return `It will rise ${then.red > 0.5 ? "red " : ""}in the ${COMPASS[eighth(then.azimuth)]}${side(then)}.`;
  }
  const where = look.altitude > 65 ? "High overhead" : `${look.altitude < PALE ? "Low" : "Up"}${look.red > 0.5 ? " and red" : look.red > 0.1 ? " and amber" : ""} in the ${COMPASS[eighth(look.azimuth)]}`;
  const line = `${where}${side(look)}.`;
  if (look.red <= 0.1) return line;
  // It won't turn pale by climbing out of haze.
  if (haze > 0.1) return `${line} Haze in the air reddens it.`;
  if (read(now + 5 * MINUTE).altitude < look.altitude) return `${line} It reddens as it sinks.`;
  for (let t = now + 5 * MINUTE; t < now + 12 * HOUR_MS; t += 5 * MINUTE) {
    const then = read(t);
    if (then.altitude < look.altitude) break;
    // About: to the quarter of an hour, which every timezone's clock shares.
    if (then.red <= haze) return `${line} It turns pale as it climbs, by about ${clockText(new Date(Math.ceil(t / (15 * MINUTE)) * 15 * MINUTE), timeZone)}.`;
  }
  return line;
}

export interface MoonDay {
  // Absent when the moon doesn't rise (or set) that day, as happens about
  // once a month.
  rise?: Date;
  set?: Date;
  // Up, or down, all day: far north or south.
  always?: "up" | "down";
}

// moonOf is the moon's rising and setting in the day that starts at start
// (midnight where it is, see midnightIn): the altitude sampled every hour
// and each crossing found on a parabola through three samples.
export function moonOf(start: Date, latitude: number, longitude: number): MoonDay {
  const t = start.getTime();
  const HC = 0.133 * RAD;
  const at = (hours: number) => moonAltitude(t + hours * HOUR_MS, latitude, longitude) - HC;
  let h0 = at(0);
  let rise: number | undefined;
  let set: number | undefined;
  let ye = 0;
  for (let i = 1; i <= 24; i += 2) {
    const h1 = at(i);
    const h2 = at(i + 1);
    const a = (h0 + h2) / 2 - h1;
    const b = (h2 - h0) / 2;
    const xe = -b / (2 * a);
    ye = (a * xe + b) * xe + h1;
    const d = b * b - 4 * a * h1;
    let roots = 0;
    let x1 = 0;
    let x2 = 0;
    if (d >= 0) {
      const dx = Math.sqrt(d) / (Math.abs(a) * 2);
      x1 = xe - dx;
      x2 = xe + dx;
      if (Math.abs(x1) <= 1) roots++;
      if (Math.abs(x2) <= 1) roots++;
      if (x1 < -1) x1 = x2;
    }
    if (roots === 1) {
      if (h0 < 0) rise = i + x1;
      else set = i + x1;
    } else if (roots === 2) {
      rise = i + (ye < 0 ? x2 : x1);
      set = i + (ye < 0 ? x1 : x2);
    }
    if (rise !== undefined && set !== undefined) break;
    h0 = h2;
  }
  const day: MoonDay = {};
  if (rise !== undefined) day.rise = new Date(t + rise * HOUR_MS);
  if (set !== undefined) day.set = new Date(t + set * HOUR_MS);
  if (rise === undefined && set === undefined) day.always = ye > 0 ? "up" : "down";
  return day;
}

// nextPhase is the next moment after from when the moon reaches target (0.5
// full, 0 new), found hour by hour then halved down to a minute.
export function nextPhase(from: Date, target: 0 | 0.5): Date {
  // How far past target the phase is, 0 to 1: it climbs through the month
  // and drops back to 0 as it passes target.
  const past = (ms: number) => (((moonLightAt(new Date(ms)).phase - target) % 1) + 1) % 1;
  const lo = from.getTime();
  let before = past(lo);
  for (let hi = lo + HOUR_MS; hi <= lo + 31 * DAY_MS; hi += HOUR_MS) {
    const now = past(hi);
    if (now < before) {
      let a = hi - HOUR_MS;
      let b = hi;
      while (b - a > 60_000) {
        const mid = (a + b) / 2;
        if (past(mid) < past(a)) b = mid;
        else a = mid;
      }
      return new Date(b);
    }
    before = now;
  }
  return new Date(lo + 29.53 * DAY_MS);
}

// midnightIn is the moment a date (YYYY-MM-DD) starts in a timezone, or on
// this device when the zone is unknown.
export function midnightIn(date: string, timeZone?: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d);
  const wallOf = (ms: number) => {
    const read = (zone?: string) => {
      const parts = new Intl.DateTimeFormat("en-GB", {
        timeZone: zone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).formatToParts(ms);
      const v = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
      return Date.UTC(v("year"), v("month") - 1, v("day"), v("hour"), v("minute"));
    };
    try {
      return read(timeZone);
    } catch {
      return read();
    }
  };
  // The zone's offset at the guess, then again at the answer, in case a
  // clock change falls between.
  let at = guess - (wallOf(guess) - guess);
  at = guess - (wallOf(at) - at);
  return new Date(at);
}
