import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { minuteIn, useMinuteOfDay } from "@/hooks/use-clock";
import { useUserTimezone } from "@/hooks/use-user-timezone";
import { addDays } from "@/lib/daily";
import { TWILIGHT, sunOf } from "@/lib/sun";
import { DayLine } from "./day-line";
import { useQuests } from "@/hooks/use-quests";
import { isCleared, questsOn } from "@/lib/quests";
import { greetingOf, litWindows, sceneOf, timeOfDay, weatherText } from "@/lib/sky";
import { WEATHER_LASTS, fetchWeather, keepWeather, lastWeather, useCities } from "@/lib/weather";
import { SkyScene } from "./sky-scene";
import { SkySheet } from "./sky-sheet";

const longDay = (date: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

// HomeSky is the top of Home: the sky as it is now, a greeting, and the
// weather. A tap anywhere on the sky (or the weather line, or the day line)
// opens Today's sky, which also changes the city; with no city yet it opens
// on choosing one.
export function HomeSky({ demo }: { demo?: boolean }) {
  const { quests, today } = useQuests();
  const minute = useMinuteOfDay();
  const time = timeOfDay(Math.floor(minute / 60));
  const { current: city } = useCities();
  const timezone = useUserTimezone().data?.timezone;
  const sun = city ? sunOf(today, city.latitude, city.longitude) : null;
  const sunTomorrow = city ? sunOf(addDays(today, 1), city.latitude, city.longitude) : null;
  const [open, setOpen] = useState(false);
  const { data: weather, isError } = useQuery({
    queryKey: ["weather", city?.latitude, city?.longitude],
    queryFn: async ({ signal }) => {
      const read = await fetchWeather(city!, signal);
      keepWeather(city!, read);
      return read;
    },
    initialData: () => lastWeather(city)?.data,
    initialDataUpdatedAt: () => lastWeather(city)?.at,
    enabled: city !== null,
    staleTime: WEATHER_LASTS,
    refetchInterval: WEATHER_LASTS,
    retry: false,
  });
  // After a failed read the last answer is too old to show as now.
  const now = city && !isError ? weather : undefined;

  const todays = questsOn(quests ?? [], today);
  const cleared = todays.filter((q) => isCleared(q, today)).length;
  const bodyLeft = todays.some((q) => q.area === "body" && !isCleared(q, today));
  const line = now && city ? weatherText(now, city.name, bodyLeft) : longDay(today);

  return (
    <>
      <SkyScene
        time={time}
        minute={minute}
        day={sun ? { rise: minuteIn(timezone, sun.rise), set: minuteIn(timezone, sun.set) } : undefined}
        below={
          sun && (
            // The day line opens Today's sky too; the sky's own button is
            // the way there by keyboard.
            <div onClick={() => setOpen(true)} className="cursor-pointer" role="presentation">
              <DayLine today={sun} tomorrow={sunTomorrow} timeZone={timezone} />
            </div>
          )
        }
        sky={now?.sky}
        scene={sceneOf(today, time, now?.sky)}
        lit={litWindows(cleared, todays.length)}
        cleared={todays.length > 0 && cleared === todays.length}
      >
        <button
          type="button"
          aria-label={city ? "Today's sky" : "Choose a city for the weather"}
          onClick={() => setOpen(true)}
          className="absolute inset-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        />
        {/* Taps on the words reach the sky's button beneath. */}
        <header className="pointer-events-none relative px-4 pb-3 md:px-6 md:pb-4">
          {demo && <p className="mb-1 font-mono text-[10px] uppercase tracking-[0.18em]">Demo</p>}
          <h1 className="max-w-[12em] text-balance text-[2rem] font-semibold leading-[1.08] tracking-tight md:text-4xl">
            {greetingOf({ date: today, time, sky: now?.sky, cleared, total: todays.length })}
          </h1>
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="pointer-events-auto -mx-2 flex min-h-11 items-center gap-1.5 rounded-md px-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span>{line}</span>
            <MapPin className="h-3 w-3 shrink-0 opacity-60" aria-hidden />
            <span className="sr-only">. {city ? "Today's sky and the city" : "Choose a city for the weather"}</span>
          </button>
        </header>
      </SkyScene>
      {open && (
        <SkySheet
          city={city}
          weather={now}
          sun={sun}
          light={city ? sunOf(today, city.latitude, city.longitude, TWILIGHT) : null}
          tomorrow={sunTomorrow}
          yesterday={city ? sunOf(addDays(today, -1), city.latitude, city.longitude) : null}
          timeZone={timezone}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
