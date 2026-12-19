// When the sun rises and sets at a place, worked out on the device from its
// position (the sunrise equation, within a minute or two), so it needs no
// request and works offline. Home's day line and its drawn sun use it.

const RAD = Math.PI / 180;
const DAY_MS = 86_400_000;
const J1970 = 2440587.5;
const J2000 = 2451545;

const julianOf = (ms: number) => ms / DAY_MS + J1970;
const msOf = (julian: number) => Math.round((julian - J1970) * DAY_MS);

export interface SunDay {
  rise: Date;
  set: Date;
}

// The sun's centre this far below the horizon (degrees) is sunrise and
// sunset (refraction and its radius counted), and civil twilight's ends:
// first light and last light, when it is light enough to see by outdoors.
export const RISE = -0.833;
export const TWILIGHT = -6;

// sunOf is a date's sunrise and sunset at a place, or null when the sun
// stays up or down all day there. Given angle, the moments the sun's centre
// passes that height instead (TWILIGHT for first and last light).
export function sunOf(date: string, latitude: number, longitude: number, angle = RISE): SunDay | null {
  const [y, m, d] = date.split("-").map(Number);
  const n = Math.ceil(julianOf(Date.UTC(y, m - 1, d)) - J2000 + 0.0008);
  const mean = n - longitude / 360;
  const anomaly = (357.5291 + 0.98560028 * mean) % 360;
  const M = anomaly * RAD;
  const centre = 1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M);
  const lambda = ((anomaly + centre + 180 + 102.9372) % 360) * RAD;
  const transit = J2000 + mean + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * lambda);
  const declination = Math.asin(Math.sin(lambda) * Math.sin(23.4397 * RAD));
  const phi = latitude * RAD;
  const cos = (Math.sin(angle * RAD) - Math.sin(phi) * Math.sin(declination)) / (Math.cos(phi) * Math.cos(declination));
  if (cos < -1 || cos > 1) return null;
  const half = Math.acos(cos) / RAD / 360;
  return { rise: new Date(msOf(transit - half)), set: new Date(msOf(transit + half)) };
}

export const lengthText = (ms: number) => {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h === 0 ? `${m}m` : m === 0 ? `${h}h` : `${h}h ${m}m`;
};

// The light's first and last hour.
export const GOLDEN = 60 * 60_000;

export interface DayLine {
  // How far the sun is through the day, 0 to 1; null while it is down.
  through: number | null;
  // What comes next, in a few words.
  caption: string;
  // While the sun is down (coregateway#226): the night from the last sunset
  // to the next sunrise, and how far through it, 0 to 1. Absent when either
  // end isn't known.
  night?: { from: Date; to: Date; through: number };
}

const nightOf = (at: number, from: Date | undefined, to: Date | undefined): DayLine["night"] =>
  from && to && to > from ? { from, to, through: Math.min(1, Math.max(0, (at - from.getTime()) / (to.getTime() - from.getTime()))) } : undefined;

// dayLineOf says where the day stands: before sunrise, the golden hours,
// the day, and after sunset (when tomorrow's sunrise is next).
export function dayLineOf(now: Date, today: SunDay, tomorrow: SunDay | null, yesterday: SunDay | null = null): DayLine {
  const at = now.getTime();
  const rise = today.rise.getTime();
  const set = today.set.getTime();
  const night = (n: DayLine["night"]) => (n ? { night: n } : {});
  if (at < rise) return { through: null, caption: `Sunrise in ${lengthText(rise - at)}`, ...night(nightOf(at, yesterday?.set, today.rise)) };
  if (at >= set) {
    return {
      through: null,
      caption: tomorrow ? `Sunrise in ${lengthText(tomorrow.rise.getTime() - at)}` : "The sun is down",
      ...night(nightOf(at, today.set, tomorrow?.rise)),
    };
  }
  const through = (at - rise) / (set - rise);
  if (at - rise < GOLDEN) return { through, caption: `Golden hour, ${lengthText(rise + GOLDEN - at)} more` };
  if (set - at <= GOLDEN) return { through, caption: `Golden hour · sunset in ${lengthText(set - at)}` };
  return { through, caption: `Sunset in ${lengthText(set - at)}` };
}

// clockText is a moment on the clock in a timezone ("6:16 AM"), or the
// device's when that zone is unknown.
export function clockText(d: Date, timeZone?: string): string {
  const show = (zone?: string) => new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone }).format(d);
  try {
    return show(timeZone);
  } catch {
    return show();
  }
}

// daylightChange says how today's daylight compares with yesterday's: in
// minutes, or in seconds near a solstice, when it hardly moves.
export function daylightChange(today: SunDay, yesterday: SunDay | null): string | null {
  if (!yesterday) return null;
  const span = (d: SunDay) => d.set.getTime() - d.rise.getTime();
  const diff = Math.round((span(today) - span(yesterday)) / 1000);
  if (diff === 0) return "the same as yesterday";
  const size = Math.abs(diff) < 60 ? `${Math.abs(diff)}s` : lengthText(Math.abs(diff) * 1000);
  return `${size} ${diff > 0 ? "longer" : "shorter"} than yesterday`;
}

// SunMoment is one row of the sun's day: its name and when, or from and to.
export interface SunMoment {
  name: string;
  at: Date;
  until?: Date;
}

// sunMoments are the sun's day in order: first light, sunrise, the morning
// golden hour, the evening one, sunset and last light (left out where the
// twilight never ends).
export function sunMoments(day: SunDay, light: SunDay | null): SunMoment[] {
  const rise = day.rise.getTime();
  const set = day.set.getTime();
  return [
    ...(light ? [{ name: "First light", at: light.rise }] : []),
    { name: "Sunrise", at: day.rise },
    { name: "Golden hour", at: day.rise, until: new Date(Math.min(rise + GOLDEN, set)) },
    { name: "Golden hour", at: new Date(Math.max(set - GOLDEN, rise)), until: day.set },
    { name: "Sunset", at: day.set },
    ...(light ? [{ name: "Last light", at: light.set }] : []),
  ];
}
