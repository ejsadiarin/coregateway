import { altitude, daysOf, declination, moonLookAt, rightAscension, siderealTime, sunLongitude } from "./moon";
import { clockText } from "./sun";
import type { City } from "./weather";

// Meteor showers, worked out on the device (coregateway#303). Each comes
// back where the earth crosses its stream, so a place in the orbit gives its
// peak in any year. From the International Meteor Organization's 2027
// calendar, Table 5: the sun's longitude at the peak (J2000), the radiant,
// the population index r, and the rate with the radiant overhead in a
// perfect sky (ZHR). fade is roughly how fast it falls off either side of
// the peak: the rate drops tenfold in 1/fade degrees, about as many days.
interface Shower {
  name: string;
  sun: number;
  ra: number;
  dec: number;
  r: number;
  zhr: number;
  fade: number;
}
export const SHOWERS: Shower[] = [
  { name: "Quadrantids", sun: 283.15, ra: 230, dec: 49, r: 2.1, zhr: 80, fade: 2 },
  { name: "Lyrids", sun: 32.32, ra: 271, dec: 34, r: 2.1, zhr: 18, fade: 0.25 },
  { name: "Eta Aquariids", sun: 45.5, ra: 338, dec: -1, r: 2.4, zhr: 50, fade: 0.08 },
  { name: "Delta Aquariids", sun: 128, ra: 340, dec: -16, r: 2.5, zhr: 25, fade: 0.09 },
  { name: "Perseids", sun: 140, ra: 48, dec: 58, r: 2.2, zhr: 110, fade: 0.25 },
  { name: "Orionids", sun: 208, ra: 95, dec: 16, r: 2.5, zhr: 20, fade: 0.12 },
  { name: "Leonids", sun: 235.27, ra: 152, dec: 22, r: 2.5, zhr: 15, fade: 0.4 },
  { name: "Geminids", sun: 262.2, ra: 112, dec: 33, r: 2.6, zhr: 150, fade: 0.4 },
  { name: "Ursids", sun: 270.7, ra: 217, dec: 76, r: 2.8, zhr: 10, fade: 0.6 },
];

const RAD = Math.PI / 180;
const DAY = 86_400_000;
const STEP = 15 * 60_000;
// Fewer an hour than this isn't worth going out for.
const WORTH = 3;

// longitudeAt is the sun's longitude in degrees, J2000 as the calendar's:
// sunLongitude counts from that equinox already, but holds the earth's
// perihelion still, which moves on by 0.32 degrees a century.
const longitudeAt = (ms: number) => {
  const d = daysOf(ms);
  return sunLongitude(d) / RAD + (d / 36525) * 0.3225;
};
// How far the sun is past a longitude, -180 to 180 degrees.
const past = (ms: number, sun: number) => ((((longitudeAt(ms) - sun + 180) % 360) + 360) % 360) - 180;

// peakNear is a shower's peak nearest a moment.
export function peakNear(shower: Shower, at: number): number {
  let t = at;
  for (let i = 0; i < 5; i++) t -= (past(t, shower.sun) / 0.98565) * DAY;
  return t;
}

// rateAt is how many meteors an hour someone in a dark place sees; 0 by day
// or with the radiant down. Moonless leaves the moon's glare out.
export function rateAt(shower: Shower, at: number, city: City, moonless = false): number {
  const d = daysOf(at);
  const sidereal = siderealTime(d, -city.longitude * RAD);
  const phi = city.latitude * RAD;
  const l = sunLongitude(d);
  // Dark enough for the fainter stars: the sun 12 degrees down.
  if (altitude(sidereal - rightAscension(l, 0), phi, declination(l, 0)) > -12 * RAD) return 0;
  const height = Math.sin(altitude(sidereal - shower.ra * RAD, phi, shower.dec * RAD));
  if (height <= 0) return 0;
  const moon = moonLookAt(new Date(at), city.latitude, city.longitude);
  // A high full moon hides stars two magnitudes brighter than a dark sky's.
  const glare = moon.up && !moonless ? 2 * moon.lit * Math.sqrt(Math.sin(moon.altitude * RAD)) : 0;
  return shower.zhr * height * shower.r ** -glare * 10 ** (-shower.fade * Math.abs(past(at, shower.sun)));
}

interface Best {
  rate: number;
  at: number;
}
// A night runs from one noon by the sun to the next.
const noonBefore = (at: number, city: City) => {
  const shift = (0.5 - city.longitude / 360) * DAY;
  return Math.floor((at - shift) / DAY) * DAY + shift;
};
function bestFrom(shower: Shower, from: number, to: number, city: City, moonless = false): Best {
  let best: Best = { rate: 0, at: from };
  for (let t = Math.ceil(from / STEP) * STEP; t < to; t += STEP) {
    const rate = rateAt(shower, t, city, moonless);
    if (rate > best.rate) best = { rate, at: t };
  }
  return best;
}

// bestNight is the noon that begins a shower's best night round a peak, and
// its best moment: of the night the peak falls in and those beside it.
function bestNight(shower: Shower, peak: number, city: City): { noon: number; best: Best } {
  const middle = noonBefore(peak, city);
  return [middle, middle - DAY, middle + DAY]
    .map((noon) => ({ noon, best: bestFrom(shower, noon, noon + DAY, city) }))
    .reduce((a, b) => (b.best.rate > a.best.rate ? b : a));
}

const about = (n: number) => (n < 10 ? Math.round(n) : Math.round(n / 5) * 5);
// To the half hour, as the rate climbs and falls slowly.
const clock = (at: number, timeZone?: string) => clockText(new Date(Math.round(at / (2 * STEP)) * 2 * STEP), timeZone).replace(":00", "");

export interface Tonight {
  // In a few words, for Home's note, and with the number, for Today's sky.
  note: string;
  text: string;
  // How many an hour can be seen now: 0 by day.
  rate: number;
}

// showerTonight is the shower whose best night this is, from noon until the
// sky pales; the richest, if there are two.
export function showerTonight(at: number, city: City, timeZone?: string): Tonight | null {
  const noon = noonBefore(at, city);
  let top: (Tonight & { most: number }) | null = null;
  for (const shower of SHOWERS) {
    if (Math.abs(past(at, shower.sun)) > 3) continue;
    const night = bestNight(shower, peakNear(shower, at), city);
    if (night.noon !== noon || (top && top.most >= night.best.rate)) continue;
    const left = bestFrom(shower, at, noon + DAY, city);
    const { name } = shower;
    const meteors = `${name.slice(0, -1)} meteors`;
    const rate = rateAt(shower, at, city);
    if (night.best.rate < WORTH) {
      // Over once the sun is on its way up, seen or not.
      if (at >= noon + 0.7 * DAY) continue;
      const moonlit = bestFrom(shower, noon, noon + DAY, city, true).rate >= WORTH;
      const why = moonlit ? "but the moon hides most" : `best from the ${shower.dec > 0 ? "north" : "south"}`;
      const note = `${meteors} peak tonight, ${why}`;
      top = { note, rate, most: night.best.rate, text: note };
    } else if (left.rate >= 1) {
      const when = left.at - at < 2 * STEP ? "best now" : `best about ${clock(left.at, timeZone)}`;
      top = { note: `${meteors} tonight, ${when}`, rate, most: night.best.rate, text: `${meteors} tonight: up to ${about(left.rate)} an hour, ${when}` };
    }
  }
  return top && { note: top.note, rate: top.rate, text: top.text };
}

// nextShower is the next shower worth seeing from the city, after tonight.
export function nextShower(at: number, city: City, timeZone?: string): string | null {
  const noon = noonBefore(at, city);
  const next = SHOWERS.map((shower) => {
    let night = bestNight(shower, peakNear(shower, at), city);
    if (night.noon <= noon) night = bestNight(shower, peakNear(shower, at + 365.25 * DAY), city);
    return { shower, ...night };
  })
    .filter((n) => n.best.rate >= WORTH && n.noon > noon)
    .sort((a, b) => a.noon - b.noon)[0];
  if (!next) return null;
  const show = (zone?: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: zone }).format(next.best.at);
  let day: string;
  try {
    day = show(timeZone);
  } catch {
    day = show();
  }
  return `Meteors, ${day}: ${next.shower.name}, up to ${about(next.best.rate)} an hour from ${city.name}, best about ${clock(next.best.at, timeZone)}`;
}
