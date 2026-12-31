import { useSyncExternalStore } from "react";
import { type Sky, skyOf } from "@/lib/sky";

// The weather on Home (coregateway#210), from Open-Meteo: free, no key, CC BY
// 4.0. The browser asks it directly, and only once a city is chosen. Cities
// stay on this device, and their coordinates go out rounded to 0.1° (about
// 11 km).

export interface City {
  id: number;
  name: string;
  // Its region and country, to tell two of one name apart.
  region: string;
  latitude: number;
  longitude: number;
}

export interface Cities {
  current: City | null;
  // Chosen before, newest first, the current one left out.
  recent: City[];
}

export const OPEN_METEO = "https://open-meteo.com/";
const KEY = "home:cities";
const RECENT = 5;
const NONE: Cities = { current: null, recent: [] };
const listeners = new Set<() => void>();
let cached: { raw: string | null; value: Cities } = { raw: null, value: NONE };

function read(): Cities {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    // Storage blocked: no city.
  }
  if (raw === cached.raw) return cached.value;
  cached = { raw, value: parseCities(raw) };
  return cached.value;
}

// parseCities reads the saved cities, keeping only whole ones.
export function parseCities(raw: string | null): Cities {
  try {
    const got = JSON.parse(raw ?? "null") as Partial<Cities> | null;
    if (got && typeof got === "object") {
      return {
        current: isCity(got.current) ? got.current : null,
        recent: Array.isArray(got.recent) ? got.recent.filter(isCity) : [],
      };
    }
  } catch {
    // Not ours, or damaged: start over.
  }
  return NONE;
}

// isCity says a saved entry is a whole city: one that isn't (damaged, or
// from an older Core) is left out rather than breaking what lists it.
function isCity(c: unknown): c is City {
  if (!c || typeof c !== "object") return false;
  const x = c as Record<string, unknown>;
  return (
    typeof x.id === "number" &&
    typeof x.name === "string" &&
    typeof x.latitude === "number" &&
    typeof x.longitude === "number" &&
    (x.region === undefined || typeof x.region === "string")
  );
}

// chosen is the cities once city is picked (null for none).
export function chosen(now: Cities, city: City | null): Cities {
  const recent = [now.current, ...now.recent].filter((c): c is City => c !== null && c.id !== city?.id);
  return { current: city, recent: recent.slice(0, RECENT) };
}

export function chooseCity(city: City | null): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(chosen(read(), city)));
  } catch {
    // Storage blocked: nothing is kept.
  }
  listeners.forEach((l) => l());
}

export function useCities(): Cities {
  return useSyncExternalStore((onChange) => {
    listeners.add(onChange);
    const onStorage = (e: StorageEvent) => e.key === KEY && onChange();
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, read);
}

const tenth = (n: number) => Math.round(n * 10) / 10;

// ask sends nothing but the query: no cookies, and not where it came from.
async function ask<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { credentials: "omit", referrerPolicy: "no-referrer", signal });
  if (!res.ok) throw new Error(`Open-Meteo answered ${res.status}`);
  return res.json();
}

// Hour is one hour of the forecast: when it starts (ms), its temperature,
// the chance of rain in it (percent, null when the model gives none) and its
// sky.
export interface Hour {
  at: number;
  temperature: number;
  rain: number | null;
  sky: Sky;
}

export interface Weather {
  temperature: number;
  sky: Sky;
  // The hours from this one on, for Today's sky; missing, as the three
  // after them, from an answer kept before they were asked for.
  hours?: Hour[];
  // Every hour asked for (ASKED_HOURS), for the rest of today.
  ahead?: Hour[];
  // What it feels like (°), the humidity (percent) and the wind (km/h).
  feels?: number;
  humidity?: number;
  wind?: number;
}

// HOURS is how many hours Today's sky shows: this one and the next twelve.
export const HOURS = 13;
// ASKED_HOURS always reaches the end of today, from any hour of it.
export const ASKED_HOURS = 25;

// An answer is good for a quarter of an hour, as long as Open-Meteo's own
// takes to change, across visits too: the last one is kept
// on this device with its place and time.
export const WEATHER_LASTS = 15 * 60_000;
const LAST = "home:weather";
const placeOf = (city: City) => `${tenth(city.latitude)},${tenth(city.longitude)}`;

export function lastWeather(city: City | null, now = Date.now()): { data: Weather; at: number } | undefined {
  try {
    const last = JSON.parse(localStorage.getItem(LAST) ?? "null") as { place: string; at: number; data: Weather } | null;
    if (city && last?.place === placeOf(city) && now >= last.at && now - last.at < WEATHER_LASTS) return last;
  } catch {
    // Blocked or damaged: ask again.
  }
}

export function keepWeather(city: City, data: Weather, at = Date.now()): void {
  try {
    localStorage.setItem(LAST, JSON.stringify({ place: placeOf(city), at, data }));
  } catch {
    // Storage blocked: the next visit asks again.
  }
}

export async function fetchWeather(city: City, signal?: AbortSignal): Promise<Weather> {
  const query = new URLSearchParams({
    latitude: String(tenth(city.latitude)),
    longitude: String(tenth(city.longitude)),
    current: "temperature_2m,weather_code,precipitation,cloud_cover,apparent_temperature,relative_humidity_2m,wind_speed_10m",
    hourly: "temperature_2m,precipitation_probability,weather_code",
    forecast_hours: String(ASKED_HOURS),
    timeformat: "unixtime",
  });
  const { current, hourly } = await ask<{
    current?: {
      temperature_2m?: number;
      weather_code?: number;
      precipitation?: number;
      cloud_cover?: number;
      apparent_temperature?: number;
      relative_humidity_2m?: number;
      wind_speed_10m?: number;
    };
    hourly?: HourlyAnswer;
  }>(
    `https://api.open-meteo.com/v1/forecast?${query}`,
    signal,
  );
  if (typeof current?.temperature_2m !== "number" || typeof current.weather_code !== "number") {
    throw new Error("Open-Meteo sent no current weather");
  }
  const ahead = hoursOf(hourly);
  return {
    temperature: current.temperature_2m,
    sky: skyNow(current.weather_code, current.precipitation, current.cloud_cover),
    hours: ahead.slice(0, HOURS),
    ahead,
    feels: current.apparent_temperature,
    humidity: current.relative_humidity_2m,
    wind: current.wind_speed_10m,
  };
}

// Air is what is in the air: how much light haze, smoke and dust stop (the
// aerosol optical depth: under 0.2 is clear, over 1 is thick), and the fine
// smoke near the ground (PM2.5, µg/m³).
export interface Air {
  depth: number;
  smoke: number;
}

// AIR_LASTS: the model has one value an hour.
export const AIR_LASTS = 60 * 60_000;

// fetchAir reads the air over a city (coregateway#302). Only the moon's
// colour waits for it, so it gives up after ten seconds.
export async function fetchAir(city: City, signal?: AbortSignal): Promise<Air> {
  const query = new URLSearchParams({
    latitude: String(tenth(city.latitude)),
    longitude: String(tenth(city.longitude)),
    current: "aerosol_optical_depth,pm2_5",
  });
  const limit = new AbortController();
  const stop = () => limit.abort();
  const timer = setTimeout(stop, 10_000);
  signal?.addEventListener("abort", stop);
  try {
    const { current } = await ask<{ current?: { aerosol_optical_depth?: number | null; pm2_5?: number | null } }>(
      `https://air-quality-api.open-meteo.com/v1/air-quality?${query}`,
      limit.signal,
    );
    return { depth: current?.aerosol_optical_depth ?? 0, smoke: current?.pm2_5 ?? 0 };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", stop);
  }
}

// hazeOf is how much the air adds to a moon's red, 0 to 0.7: nothing on a
// clear day, amber in thick haze, red in smoke or a dust storm.
export const hazeOf = (air: Air | undefined): number => (air ? Math.min(0.7, Math.max(0, (air.depth - 0.3) * 0.5, (air.smoke - 50) / 300)) : 0);

interface HourlyAnswer {
  time?: number[];
  temperature_2m?: (number | null)[];
  precipitation_probability?: (number | null)[];
  weather_code?: (number | null)[];
}

// hoursOf reads Open-Meteo's hourly columns (unix seconds) into hours,
// leaving out any it has no temperature or sky for.
export function hoursOf(hourly: HourlyAnswer | undefined): Hour[] {
  const hours: Hour[] = [];
  (hourly?.time ?? []).forEach((t, i) => {
    const temperature = hourly?.temperature_2m?.[i];
    const code = hourly?.weather_code?.[i];
    if (typeof t !== "number" || typeof temperature !== "number" || typeof code !== "number") return;
    const rain = hourly?.precipitation_probability?.[i];
    hours.push({ at: t * 1000, temperature, rain: typeof rain === "number" ? rain : null, sky: skyOf(code) });
  });
  return hours;
}

// Under this chance (percent) rain isn't worth an hour.
const LIKELY = 20;

// rainToday says how likely rain is in what is left of today, and when most
// (coregateway#286): the first of the likeliest hours, by the clock of
// timeZone. Nothing when the forecast gives no chance.
export function rainToday(ahead: Hour[] | undefined, now: number, timeZone?: string): string | null {
  const dayOf = (at: number) => new Intl.DateTimeFormat("en-CA", { timeZone }).format(at);
  let most: { at: number; rain: number } | null = null;
  for (const { at, rain } of ahead ?? []) {
    if (rain === null || at + HOUR <= now || dayOf(Math.max(at, now)) !== dayOf(now)) continue;
    if (!most || rain > most.rain) most = { at, rain };
  }
  if (!most) return null;
  if (most.rain < LIKELY) return "Rain unlikely today";
  const chance = `${Math.round(most.rain)}%`;
  if (most.at <= now) return `Rain likeliest now, ${chance}`;
  return `Rain likeliest around ${new Intl.DateTimeFormat("en-US", { hour: "numeric", timeZone }).format(most.at)}, ${chance}`;
}
const HOUR = 3_600_000;

// Less than this in a quarter of an hour (mm) is a trace: the forecast model
// calls 0.03 mm under a mostly clear sky drizzle, and nobody there would.
const FELT = 0.1;

// skyNow is the sky a code means, with a trace of rain left out: then the
// cloud decides.
export function skyNow(code: number, rain?: number, cloud?: number): Sky {
  const sky = skyOf(code);
  if ((sky !== "drizzle" && sky !== "rain") || rain === undefined || rain >= FELT) return sky;
  return cloud !== undefined && cloud < 40 ? "clear" : "cloud";
}

interface Place {
  id: number;
  name: string;
  latitude: number;
  longitude: number;
  admin1?: string;
  admin2?: string;
  admin3?: string;
  country?: string;
  timezone?: string;
}

// cityOf keeps of a place only what is needed, its position rounded.
export const cityOf = (p: Place): City => ({
  id: p.id,
  name: p.name,
  // With its province: the Philippines alone has a dozen San Juans.
  region: [p.admin2?.replace(/^Province of /, ""), p.admin1, p.country].filter((s) => s && s !== p.name).join(", "),
  latitude: tenth(p.latitude),
  longitude: tenth(p.longitude),
});

// Open-Meteo ranks by size over the whole world, so a small town comes far
// down its list: ask for all it gives and show the likeliest.
const ASKED = 100;
const SHOWN = 20;

async function placesCalled(name: string, signal?: AbortSignal): Promise<Place[]> {
  const query = new URLSearchParams({ name, count: String(ASKED), language: "en", format: "json" });
  const { results } = await ask<{ results?: Place[] }>(`https://geocoding-api.open-meteo.com/v1/search?${query}`, signal);
  return results ?? [];
}

const wordsOf = (text: string) => text.toLowerCase().split(/[\s,]+/).filter(Boolean);

// isIn says whether words all name where p is: its province, region or country.
function isIn(p: Place, words: string[]): boolean {
  const where = wordsOf([p.admin3, p.admin2, p.admin1, p.country].filter(Boolean).join(" "));
  return words.every((w) => where.some((part) => part.startsWith(w)));
}

// searchCities finds cities by the start of their name, and where they are
// ("San Juan La Union", with or without a comma). Open-Meteo searches names
// alone, so the last words are then taken as the place, until something in
// this device's time zone turns up (Mexico has a town called San Juan la
// Unión). Those in its time zone come first.
export async function searchCities(
  typed: string,
  signal?: AbortSignal,
  zone = Intl.DateTimeFormat().resolvedOptions().timeZone,
): Promise<City[]> {
  const comma = typed.indexOf(",");
  const words = typed.trim().split(/\s+/);
  const tries: [string, string[]][] =
    comma >= 0
      ? [[typed.slice(0, comma).trim(), wordsOf(typed.slice(comma))]]
      : words.map((_, i) => [words.slice(0, words.length - i).join(" "), wordsOf(words.slice(words.length - i).join(" "))]);
  const here = (p: Place) => p.timezone === zone;
  const found = new Map<number, Place>();
  for (const [name, where] of tries.slice(0, 4)) {
    if (name.length < 2) break;
    for (const p of await placesCalled(name, signal)) if (isIn(p, where)) found.set(p.id, p);
    if ([...found.values()].some(here)) break;
  }
  return [...found.values()]
    .sort((a, b) => Number(here(b)) - Number(here(a)))
    .slice(0, SHOWN)
    .map(cityOf);
}
