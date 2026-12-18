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

// sunOf is a date's sunrise and sunset at a place, or null when the sun
// stays up or down all day there.
export function sunOf(date: string, latitude: number, longitude: number): SunDay | null {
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
  const cos = (Math.sin(-0.833 * RAD) - Math.sin(phi) * Math.sin(declination)) / (Math.cos(phi) * Math.cos(declination));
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
const GOLDEN = 60 * 60_000;

export interface DayLine {
  // How far the sun is through the day, 0 to 1; null while it is down.
  through: number | null;
  // What comes next, in a few words.
  caption: string;
}

// dayLineOf says where the day stands: before sunrise, the golden hours,
// the day, and after sunset (when tomorrow's sunrise is next).
export function dayLineOf(now: Date, today: SunDay, tomorrow: SunDay | null): DayLine {
  const at = now.getTime();
  const rise = today.rise.getTime();
  const set = today.set.getTime();
  if (at < rise) return { through: null, caption: `Sunrise in ${lengthText(rise - at)}` };
  if (at >= set) {
    return { through: null, caption: tomorrow ? `Sunrise in ${lengthText(tomorrow.rise.getTime() - at)}` : "The sun is down" };
  }
  const through = (at - rise) / (set - rise);
  if (at - rise < GOLDEN) return { through, caption: `Golden hour, ${lengthText(rise + GOLDEN - at)} more` };
  if (set - at <= GOLDEN) return { through, caption: `Golden hour · sunset in ${lengthText(set - at)}` };
  return { through, caption: `Sunset in ${lengthText(set - at)}` };
}
