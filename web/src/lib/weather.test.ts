import { afterEach, describe, expect, it, vi } from "vitest";
import { type City, WEATHER_LASTS, chosen, cityOf, fetchAir, fetchWeather, hazeOf, hoursOf, keepWeather, lastWeather, parseCities, rainToday, searchCities, skyNow } from "./weather";

const city = (id: number, name = `City ${id}`): City => ({ id, name, region: "", latitude: 14.6, longitude: 121 });

afterEach(() => vi.unstubAllGlobals());

describe("cities", () => {
  it("keep the last five chosen, newest first, without the current one", () => {
    let now = chosen({ current: null, recent: [] }, city(1));
    for (const id of [2, 3, 4, 5, 6, 7]) now = chosen(now, city(id));
    expect(now.current?.id).toBe(7);
    expect(now.recent.map((c) => c.id)).toEqual([6, 5, 4, 3, 2]);
    expect(chosen(now, city(4)).recent.map((c) => c.id)).toEqual([7, 6, 5, 3, 2]);
    expect(chosen(now, null)).toMatchObject({ current: null, recent: [{ id: 7 }, { id: 6 }, { id: 5 }, { id: 4 }, { id: 3 }] });
  });

  it("leave out a saved entry that isn't a whole city, rather than break what lists them", () => {
    const raw = JSON.stringify({ current: { id: 1 }, recent: [null, city(2), { name: "x" }, 5, city(3)] });
    expect(parseCities(raw)).toEqual({ current: null, recent: [city(2), city(3)] });
    expect(parseCities("not json")).toEqual({ current: null, recent: [] });
    expect(parseCities("42")).toEqual({ current: null, recent: [] });
    expect(parseCities(JSON.stringify({ current: city(1), recent: "x" }))).toEqual({ current: city(1), recent: [] });
  });

  it("are kept to a tenth of a degree", () => {
    expect(cityOf({ id: 1, name: "Manila", latitude: 14.6042, longitude: 120.9822, admin1: "Metro Manila", country: "Philippines" })).toEqual({
      id: 1, name: "Manila", region: "Metro Manila, Philippines", latitude: 14.6, longitude: 121,
    });
  });
});

it("asks Open-Meteo for the rounded place alone, with no cookies or referrer", async () => {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ current: { temperature_2m: 26.4, weather_code: 63 } })));
  vi.stubGlobal("fetch", fetch);
  expect(await fetchWeather({ ...city(1), latitude: 14.6042, longitude: 120.9822 })).toEqual({ temperature: 26.4, sky: "rain", hours: [], ahead: [] });
  const [url, init] = fetch.mock.calls[0];
  expect(Object.fromEntries(new URL(url).searchParams)).toEqual({
    latitude: "14.6",
    longitude: "121",
    current: "temperature_2m,weather_code,precipitation,cloud_cover,apparent_temperature,relative_humidity_2m,wind_speed_10m",
    hourly: "temperature_2m,precipitation_probability,weather_code",
    forecast_hours: "25",
    timeformat: "unixtime",
  });
  expect(init).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer" });
});

it("reads the hours, leaving out any with a gap", () => {
  expect(
    hoursOf({
      time: [1_800_000_000, 1_800_003_600, 1_800_007_200],
      temperature_2m: [27.1, null, 25.4],
      precipitation_probability: [10, 40, null],
      weather_code: [1, 61, 63],
    }),
  ).toEqual([
    { at: 1_800_000_000_000, temperature: 27.1, rain: 10, sky: "clear" },
    { at: 1_800_007_200_000, temperature: 25.4, rain: null, sky: "rain" },
  ]);
  expect(hoursOf(undefined)).toEqual([]);
});

describe("the day's rain", () => {
  // Manila's noon, and the chance in each hour from it.
  const noon = Date.parse("2027-01-14T12:00:00+08:00");
  const from = (chances: (number | null)[]) => chances.map((rain, i) => ({ at: noon + i * 3_600_000, temperature: 30, rain, sky: "cloud" as const }));
  const said = (chances: (number | null)[], now = noon + 60_000) => rainToday(from(chances), now, "Asia/Manila");

  it("is the first of the likeliest hours", () => {
    expect(said([10, 30, 70, 70, 20])!.replace(/\s/g, " ")).toBe("Rain likeliest around 2 PM, 70%");
    expect(said([80, 30])).toBe("Rain likeliest now, 80%");
    expect(said([5, 19])).toBe("Rain unlikely today");
  });

  it("leaves out tomorrow, and hours gone by", () => {
    expect(said([...Array(12).fill(10), 95])).toBe("Rain unlikely today");
    expect(said([90, 40, 30], noon + 3_700_000)).toBe("Rain likeliest now, 40%");
  });

  it("is nothing without a figure", () => {
    expect(said([null, null])).toBeNull();
    expect(rainToday(undefined, noon)).toBeNull();
  });
});

it("keeps an answer for a quarter of an hour, for its own place", () => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
  keepWeather(city(1), { temperature: 26, sky: "rain" }, 1000);
  expect(lastWeather(city(1), 2000)).toMatchObject({ data: { sky: "rain" }, at: 1000 });
  expect(lastWeather({ ...city(2), latitude: 10.3 }, 2000)).toBeUndefined();
  expect(lastWeather(city(1), 1000 + WEATHER_LASTS)).toBeUndefined();
});

it("doesn't call a trace of rain rain", () => {
  expect(skyNow(51, 0.03, 30)).toBe("clear");
  expect(skyNow(51, 0.03, 80)).toBe("cloud");
  expect(skyNow(53, 0.13, 30)).toBe("drizzle");
  expect(skyNow(61, 0.5, 90)).toBe("rain");
  expect(skyNow(95, 0, 90)).toBe("storm");
  expect(skyNow(63)).toBe("rain");
});

describe("the air (coregateway#302)", () => {
  it("reddens the moon in haze or smoke, never on a clear day", () => {
    expect(hazeOf(undefined)).toBe(0);
    expect(hazeOf({ depth: 0.06, smoke: 6.8 })).toBe(0);
    expect(hazeOf({ depth: 1.1, smoke: 40 })).toBeCloseTo(0.4);
    expect(hazeOf({ depth: 0.2, smoke: 230 })).toBeCloseTo(0.6);
    expect(hazeOf({ depth: 4, smoke: 900 })).toBe(0.7);
  });

  it("is read for the city to a tenth of a degree, a gap counting as clear", async () => {
    const ask = vi.fn(async (_url: string) => new Response(JSON.stringify({ current: { aerosol_optical_depth: 0.8, pm2_5: null } })));
    vi.stubGlobal("fetch", ask);
    const city: City = { id: 1, name: "Manila", region: "", latitude: 14.6042, longitude: 120.9822 };
    expect(await fetchAir(city)).toEqual({ depth: 0.8, smoke: 0 });
    expect(ask.mock.calls[0][0]).toContain("latitude=14.6&longitude=121&");
    vi.unstubAllGlobals();
  });
});

describe("searching", () => {
  const places = [
    { id: 1, name: "San Juan", latitude: 18.5, longitude: -66.1, country: "Puerto Rico", timezone: "America/Puerto_Rico" },
    { id: 2, name: "San Juan City", latitude: 14.6, longitude: 121, admin1: "National Capital Region", country: "Philippines", timezone: "Asia/Manila" },
    { id: 3, name: "San Juan", latitude: 16.67, longitude: 120.34, admin1: "Ilocos", admin2: "Province of La Union", country: "Philippines", timezone: "Asia/Manila" },
    { id: 4, name: "San Juan la Union", latitude: 17.9, longitude: -96.9, admin1: "Oaxaca", country: "Mexico", timezone: "America/Mexico_City" },
  ];
  const answer = () =>
    vi.stubGlobal("fetch", async (url: string) => {
      const name = new URL(url).searchParams.get("name")!.toLowerCase();
      return new Response(JSON.stringify({ results: places.filter((p) => p.name.toLowerCase().startsWith(name)) }));
    });

  it("puts this time zone's cities first, each with its province", async () => {
    answer();
    const found = await searchCities("san juan", undefined, "Asia/Manila");
    expect(found.map((c) => c.id)).toEqual([2, 3, 1, 4]);
    expect(found[1].region).toBe("La Union, Ilocos, Philippines");
  });

  it("takes the province too, with or without a comma", async () => {
    answer();
    // The town abroad named just that comes after the one here.
    expect((await searchCities("San Juan La Union", undefined, "Asia/Manila")).map((c) => c.id)).toEqual([3, 4]);
    for (const typed of ["san juan, la union", "San Juan, la un"]) {
      expect((await searchCities(typed, undefined, "Asia/Manila")).map((c) => c.id)).toEqual([3]);
    }
    expect(await searchCities("San Juan, Cebu", undefined, "Asia/Manila")).toEqual([]);
  });
});
