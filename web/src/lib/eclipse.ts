import { Body, GeoMoon, GeoVector, MakeTime, NextGlobalSolarEclipse, NextLunarEclipse, Observer, ObserverVector, RotateVector, Rotation_EQJ_EQD, SearchGlobalSolarEclipse, SearchLunarEclipse, SiderealTime, type FlexibleDateTime, type Vector } from "astronomy-engine";
import { WORLD } from "./eclipse-cities";
import { clockText } from "./sun";

// Eclipses of the sun and moon, worked out on the device (coregateway#302):
// whether one is on now, how it looks from the city, and otherwise who sees
// it. Load this file lazily (use-eclipse.ts): it brings astronomy-engine,
// because moon.ts's short series is too rough for an eclipse. Penumbral
// eclipses of the moon are left out, as the eye can hardly tell.

type V = [number, number, number];
const RAD = Math.PI / 180;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const AU_KM = 149_597_870.7;
const SUN_KM = 695_700;
const MOON_KM = 1737.4;
const EARTH_KM = 6378.14;
// No eclipse lasts longer than this either side of its middle.
const REACH = 3.5 * HOUR;

const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const size = (a: V) => Math.sqrt(dot(a, a));
const unit = (a: V) => scale(a, 1 / size(a));
const of = (v: Vector): V => [v.x, v.y, v.z];

export interface Place {
  name: string;
  latitude: number;
  longitude: number;
}

// Cover is what lies over the sun or moon: a disc, its middle and radius in
// radii of the body it covers, x to the right and y down, as seen with the
// horizon level.
export interface Cover {
  x: number;
  y: number;
  r: number;
  // How much of the disc is covered, 0 to 1.
  amount: number;
  // The sun's rim shows all round the moon.
  ring: boolean;
}

// covered is how much of a disc of radius 1 a disc of radius r hides, d away.
export function covered(d: number, r: number): number {
  if (d >= 1 + r) return 0;
  if (d <= Math.abs(1 - r)) return Math.min(1, r * r);
  const a = Math.acos((d * d + 1 - r * r) / (2 * d));
  const b = Math.acos((d * d + r * r - 1) / (2 * d * r));
  return (a - Math.sin(2 * a) / 2 + r * r * (b - Math.sin(2 * b) / 2)) / Math.PI;
}

// skyOf reads where the sun and moon are at a moment, once for every place.
function skyOf(at: number) {
  const time = MakeTime(new Date(at) as FlexibleDateTime);
  const turn = Rotation_EQJ_EQD(time);
  return {
    time,
    sun: of(RotateVector(turn, GeoVector(Body.Sun, time, true))),
    moon: of(RotateVector(turn, GeoMoon(time))),
    sidereal: SiderealTime(time) * 15,
  };
}
type SkyAt = ReturnType<typeof skyOf>;

const zenithOf = (sky: SkyAt, p: Place): V => {
  const [ra, dec] = [(sky.sidereal + p.longitude) * RAD, p.latitude * RAD];
  return [Math.cos(dec) * Math.cos(ra), Math.cos(dec) * Math.sin(ra), Math.sin(dec)];
};

// coverOf puts a disc at `over` upon the body at `body` (unit vectors, radii
// in radians), as someone under zenith sees them.
function coverOf(body: V, bodyR: number, over: V, overR: number, zenith: V): Cover {
  const up = unit(sub(zenith, scale(body, dot(zenith, body))));
  const right = cross(body, up);
  const off = sub(over, body);
  const [x, y, r] = [dot(off, right) / bodyR, -dot(off, up) / bodyR, overR / bodyR];
  const d = Math.hypot(x, y);
  return { x, y, r, amount: covered(d, r), ring: r < 1 && d <= 1 - r };
}

// solarFrom is the moon over the sun from a place; null with the sun down or
// nothing covered.
function solarFrom(sky: SkyAt, p: Place): Cover | null {
  const zenith = zenithOf(sky, p);
  // Down by more than its own radius, whatever the parallax.
  if (dot(unit(sky.sun), zenith) < -0.0145) return null;
  const here = of(ObserverVector(sky.time, new Observer(p.latitude, p.longitude, 0), true));
  const [sun, moon] = [sub(sky.sun, here), sub(sky.moon, here)];
  const cover = coverOf(unit(sun), Math.asin(SUN_KM / AU_KM / size(sun)), unit(moon), Math.asin(MOON_KM / AU_KM / size(moon)), zenith);
  return cover.amount > 0.001 ? cover : null;
}

// umbraFrom is the earth's shadow over the moon, the same moment everywhere;
// only which way up it is depends on the place.
function umbraFrom(sky: SkyAt, zenith: V): Cover | null {
  const [far, moonFar] = [size(sky.sun), size(sky.moon)];
  const parallax = Math.asin(EARTH_KM / AU_KM / moonFar) + Math.asin(EARTH_KM / AU_KM / far);
  // 2% wider for the air, as almanacs have it.
  const umbra = 1.02 * (parallax - Math.asin(SUN_KM / AU_KM / far));
  const cover = coverOf(unit(sky.moon), Math.asin(MOON_KM / AU_KM / moonFar), scale(unit(sky.sun), -1), umbra, zenith);
  return cover.amount > 0.001 ? cover : null;
}
const moonHeight = (sky: SkyAt, p: Place) => {
  const here = of(ObserverVector(sky.time, new Observer(p.latitude, p.longitude, 0), true));
  return dot(unit(sub(sky.moon, here)), zenithOf(sky, p));
};
const lunarFrom = (sky: SkyAt, p: Place) => (moonHeight(sky, p) > -0.01 ? umbraFrom(sky, zenithOf(sky, p)) : null);

type Body_ = "sun" | "moon";
const from = (body: Body_) => (body === "sun" ? solarFrom : lunarFrom);

// The middle of the first eclipse not over yet, kept until it is.
const found: Partial<Record<Body_, { since: number; peak: number }>> = {};
function nextPeak(body: Body_, now: number): number {
  const kept = found[body];
  if (kept && now >= kept.since && now <= kept.peak + REACH) return kept.peak;
  const since = now - REACH;
  let peak: number;
  if (body === "sun") {
    let e = SearchGlobalSolarEclipse(new Date(since));
    while (e.peak.date.getTime() < since) e = NextGlobalSolarEclipse(e.peak);
    peak = e.peak.date.getTime();
  } else {
    let e = SearchLunarEclipse(new Date(since));
    while (e.kind === "penumbral" || e.peak.date.getTime() < since) e = NextLunarEclipse(e.peak);
    peak = e.peak.date.getTime();
  }
  found[body] = { since: now, peak };
  return peak;
}

// best is the city that sees most of it: the deepest cover of the sun, or
// the eclipsed moon highest up.
function best(body: Body_, sky: SkyAt): { place: Place; cover: Cover } | null {
  let top: { place: Place; cover: Cover; score: number } | null = null;
  for (const place of WORLD) {
    const cover = from(body)(sky, place);
    if (!cover) continue;
    const score = body === "moon" ? moonHeight(sky, place) : isTotal(cover) || cover.ring ? 2 : cover.amount;
    if (!top || score > top.score) top = { place, cover, score };
  }
  return top;
}

const isTotal = (c: Cover) => c.amount > 0.9999 && !c.ring;
const percent = (c: Cover) => Math.min(99, Math.max(1, Math.round(c.amount * 100)));

export interface EclipseNow {
  body: Body_;
  // How it looks from the city; null when it isn't seen there.
  here: Cover | null;
  text: string;
}

// eclipseNow is the eclipse going on at a moment, if any.
export function eclipseNow(at: number, city: Place | null, timeZone?: string): EclipseNow | null {
  for (const body of ["sun", "moon"] as const) {
    if (Math.abs(nextPeak(body, at) - at) > REACH) continue;
    const sky = skyOf(at);
    const name = body === "sun" ? "Solar eclipse" : "Lunar eclipse";
    const here = city && from(body)(sky, city);
    if (here) {
      let end = at;
      while (end < at + 2 * REACH && from(body)(skyOf(end), city)) end += MINUTE;
      const how = here.ring ? "a ring of sun" : isTotal(here) ? "total" : `${percent(here)}% covered`;
      return { body, here, text: `${name} here now: ${how}, until ${clockText(new Date(end), timeZone)}` };
    }
    const seen = best(body, sky);
    if (seen) {
      const { cover, place } = seen;
      const how =
        body === "moon"
          ? `${isTotal(cover) ? "total" : "partial"}, seen from ${place.name}`
          : cover.ring
            ? `a ring of sun over ${place.name}`
            : `${isTotal(cover) ? "total" : `${percent(cover)}%`} over ${place.name}`;
      return { body, here: null, text: `${name} now, ${how}` };
    }
    // Begun, but only over sea or ice so far; before it begins, nothing.
    if (body === "sun" && touchesEarth(sky)) return { body, here: null, text: `${name} now, far from any big city` };
  }
  return null;
}

// touchesEarth says whether the moon's half-shadow falls on the earth.
function touchesEarth(sky: SkyAt): boolean {
  const axis = unit(sub(sky.moon, sky.sun));
  const along = -dot(sky.moon, axis);
  if (along < 0) return false;
  const miss = size(sub(sky.moon, scale(axis, dot(sky.moon, axis)))) * AU_KM;
  const between = size(sub(sky.moon, sky.sun)) * AU_KM;
  return miss < EARTH_KM + MOON_KM + (along * AU_KM * (SUN_KM + MOON_KM)) / between;
}

export interface EclipseNext {
  body: Body_;
  peak: number;
  text: string;
}

// nextEclipses is the next eclipse of the sun and of the moon, soonest
// first, each with who sees it best and what the city will see.
export function nextEclipses(at: number, city: Place, timeZone?: string): EclipseNext[] {
  const day = (t: number) => {
    const show = (zone?: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: zone }).format(t);
    try {
      return show(timeZone);
    } catch {
      return show();
    }
  };
  return (["sun", "moon"] as const)
    .map((body) => {
      const peak = nextPeak(body, at);
      let mine: { cover: Cover; at: number } | null = null;
      let theirs: { place: Place; cover: Cover; off: number } | null = null;
      for (let t = peak - REACH; t <= peak + REACH; t += 4 * MINUTE) {
        const sky = skyOf(t);
        const cover = from(body)(sky, city);
        if (cover && (!mine || cover.amount > mine.cover.amount)) mine = { cover, at: t };
        const seen = best(body, sky);
        const depth = (c: Cover) => (body === "sun" && (c.ring || isTotal(c)) ? 2 : c.amount);
        // Of those as deep, the one nearest the middle, where it lasts longest.
        const off = Math.abs(t - peak);
        const more = seen && theirs ? depth(seen.cover) - depth(theirs.cover) : 1;
        if (seen && (!theirs || more > 0 || (more === 0 && off < theirs.off))) theirs = { ...seen, off };
      }
      const what = (c: Cover) => (c.ring ? "a ring of sun" : isTotal(c) ? "total" : `${percent(c)}% covered`);
      const name = body === "sun" ? "Solar eclipse" : "Lunar eclipse";
      const text = mine
        ? `${name}, ${day(mine.at)}: ${what(mine.cover)} from ${city.name}, most at about ${clockText(new Date(mine.at), timeZone)}`
        : `${name}, ${day(peak)}: ${theirs ? `${what(theirs.cover)} from ${theirs.place.name}, ` : ""}not seen from ${city.name}`;
      return { body, peak, text };
    })
    .sort((a, b) => a.peak - b.peak);
}
