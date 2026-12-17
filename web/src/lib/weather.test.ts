import { afterEach, describe, expect, it, vi } from "vitest";
import { type City, WEATHER_LASTS, chosen, cityOf, fetchWeather, keepWeather, lastWeather } from "./weather";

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

  it("are kept to a tenth of a degree", () => {
    expect(cityOf({ id: 1, name: "Manila", latitude: 14.6042, longitude: 120.9822, admin1: "Metro Manila", country: "Philippines" })).toEqual({
      id: 1, name: "Manila", region: "Metro Manila, Philippines", latitude: 14.6, longitude: 121,
    });
  });
});

it("asks Open-Meteo for the rounded place alone, with no cookies or referrer", async () => {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ current: { temperature_2m: 26.4, weather_code: 63 } })));
  vi.stubGlobal("fetch", fetch);
  expect(await fetchWeather({ ...city(1), latitude: 14.6042, longitude: 120.9822 })).toEqual({ temperature: 26.4, sky: "rain" });
  const [url, init] = fetch.mock.calls[0];
  expect(Object.fromEntries(new URL(url).searchParams)).toEqual({ latitude: "14.6", longitude: "121", current: "temperature_2m,weather_code" });
  expect(init).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer" });
});

it("keeps an answer for half an hour, for its own place", () => {
  const kept = new Map<string, string>();
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v) });
  keepWeather(city(1), { temperature: 26, sky: "rain" }, 1000);
  expect(lastWeather(city(1), 2000)).toMatchObject({ data: { sky: "rain" }, at: 1000 });
  expect(lastWeather({ ...city(2), latitude: 10.3 }, 2000)).toBeUndefined();
  expect(lastWeather(city(1), 1000 + WEATHER_LASTS)).toBeUndefined();
});
