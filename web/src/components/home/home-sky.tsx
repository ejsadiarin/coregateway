import { useCallback, useEffect, useMemo, useState } from "react";
import { useReducedMotion } from "motion/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CloudRain, MapPin } from "lucide-react";
import { minuteIn, useMinuteOfDay } from "@/hooks/use-clock";
import { useUserTimezone } from "@/hooks/use-user-timezone";
import { addDays } from "@/lib/daily";
import { TWILIGHT, sunOf } from "@/lib/sun";
import { showerTonight } from "@/lib/meteors";
import { moonLightAt, moonShown } from "@/lib/moon";
import { useEclipse } from "@/hooks/use-eclipse";
import { DayLine } from "./day-line";
import { useQuests } from "@/hooks/use-quests";
import { isCleared, questsOn } from "@/lib/quests";
import { greetingOf, litWindows, sceneOf, timeOfDay, weatherText } from "@/lib/sky";
import { dealVisit, rememberVisit } from "@/lib/sky-visit";
import { AIR_LASTS, WEATHER_LASTS, fetchAir, fetchWeather, hazeOf, keepWeather, lastWeather, rainToday, useCities } from "@/lib/weather";
import { holidayGreeting, holidayOf, isBirthday, useBirthday, useHolidayEffects } from "@/lib/holiday";
import { SkyNote } from "./eclipsed";
import { type Orb, OrbFlight } from "./orb-flight";
import { SkyScene } from "./sky-scene";
import { SkySheet } from "./sky-sheet";

const longDay = (date: string) =>
  new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));

// HomeSky is the top of Home: the sky as it is now, a greeting, and the
// weather. The sky answers a tap by itself (sky-play.tsx). The day line under
// it opens Today's sky, which also changes the city; so does a tap on the sun
// or moon, which flies there and puts its own card near the top. With no day line,
// the line under the greeting does, on choosing a city.
export function HomeSky({ demo }: { demo?: boolean }) {
  const { quests, today } = useQuests();
  const minute = useMinuteOfDay();
  const time = timeOfDay(Math.floor(minute / 60));
  const { current: city } = useCities();
  const timezone = useUserTimezone().data?.timezone;
  const sun = city ? sunOf(today, city.latitude, city.longitude) : null;
  const sunTomorrow = city ? sunOf(addDays(today, 1), city.latitude, city.longitude) : null;
  const sunYesterday = city ? sunOf(addDays(today, -1), city.latitude, city.longitude) : null;
  const [open, setOpen] = useState(false);
  const still = useReducedMotion();
  // The sun or moon that opened it, and whether it is still on its way.
  const [orb, setOrb] = useState<Orb | null>(null);
  const [flying, setFlying] = useState(false);
  const openWith = (tapped: Orb) => {
    setOrb(tapped);
    setFlying(!still);
    setOpen(true);
  };
  const landed = useCallback(() => setFlying(false), []);
  const festive = useHolidayEffects();
  const birthday = useBirthday();
  const holiday = festive ? holidayOf(today, birthday) : undefined;
  const queryClient = useQueryClient();
  const weatherKey = ["weather", city?.latitude, city?.longitude];
  const { data: weather, isError, dataUpdatedAt } = useQuery({
    queryKey: weatherKey,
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
  // The air, for the moon's colour alone: without it the moon is as in clear air.
  const { data: air } = useQuery({
    queryKey: ["air", city?.latitude, city?.longitude],
    queryFn: ({ signal }) => fetchAir(city!, signal),
    enabled: city !== null,
    staleTime: AIR_LASTS,
    refetchInterval: AIR_LASTS,
    retry: false,
  });
  const haze = hazeOf(air);
  const eclipse = useEclipse(city, timezone);
  // The minute moves it on.
  const shower = useMemo(() => (city && minute >= 0 ? showerTonight(Date.now(), city, timezone) : null), [city, timezone, minute]);
  // Refresh in Today's sky reads the weather again now (coregateway#219). A
  // failed refresh keeps what is shown, which is still within its quarter
  // of an hour, and says so.
  const [refreshing, setRefreshing] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const refresh = async () => {
    if (!city || refreshing) return;
    setRefreshing(true);
    setRefreshFailed(false);
    try {
      const read = await fetchWeather(city);
      keepWeather(city, read);
      queryClient.setQueryData(weatherKey, read);
    } catch {
      setRefreshFailed(true);
    } finally {
      setRefreshing(false);
    }
  };

  // A new scene each time Home is opened, the same one while it stays open.
  const [visit] = useState(() => dealVisit());
  useEffect(() => rememberVisit(visit), [visit]);
  const scene = useMemo(() => sceneOf(visit, time, now?.sky), [visit, time, now?.sky]);

  // As it looks from the city; with none, only its phase is known.
  const shade = eclipse?.body === "moon" ? eclipse.here : null;
  const look = city ? moonShown(new Date(), city.latitude, city.longitude, haze) : { ...moonLightAt(new Date()), facing: undefined, red: 0 };
  const moon = { ...look, shade };

  const todays = questsOn(quests ?? [], today);
  const cleared = todays.filter((q) => isCleared(q, today)).length;
  const bodyLeft = todays.some((q) => q.area === "body" && !isCleared(q, today));
  const line = now && city ? weatherText(now, city.name, bodyLeft) : longDay(today);
  // The minute moves it on through the day.
  const rain = useMemo(() => (minute >= 0 ? rainToday(now?.ahead, Date.now(), timezone) : null), [now?.ahead, timezone, minute]);
  const lines = (
    <span className="flex flex-wrap items-center gap-x-2">
      <span>{line}</span>
      {rain && (
        <span className="flex items-center gap-1 whitespace-nowrap">
          <CloudRain className="h-3.5 w-3.5 opacity-70" aria-hidden />
          {rain}
        </span>
      )}
    </span>
  );

  return (
    <>
      <SkyScene
        time={time}
        minute={minute}
        day={sun ? { rise: minuteIn(timezone, sun.rise), set: minuteIn(timezone, sun.set) } : undefined}
        below={
          sun && (
            <div className="relative">
              <DayLine today={sun} tomorrow={sunTomorrow} yesterday={sunYesterday} timeZone={timezone} city={city ?? undefined} haze={haze} shade={shade} hours={now?.hours} />
              <button
                type="button"
                aria-label="Today's sky"
                onClick={() => setOpen(true)}
                className="absolute inset-0 cursor-pointer outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              />
            </div>
          )
        }
        moon={moon}
        noted={eclipse !== null || shower !== null}
        meteors={shower?.rate}
        cover={eclipse?.body === "sun" ? eclipse.here : null}
        sky={now?.sky}
        scene={scene}
        lit={litWindows(cleared, todays.length)}
        cleared={todays.length > 0 && cleared === todays.length}
        date={today}
        holiday={holiday}
        onOrb={city ? openWith : undefined}
        away={open && orb !== null && !still}
      >
        {eclipse ? <SkyNote of="eclipse" text={eclipse.text} /> : shower && <SkyNote of="meteor" text={shower.note} />}
        {/* Taps on the words reach the sky beneath. */}
        <header className="pointer-events-none relative px-4 pb-3 md:px-6 md:pb-4">
          {demo && <p className="mb-1 font-mono text-[10px] uppercase tracking-[0.18em]">Demo</p>}
          <h1 className="max-w-[12em] text-balance text-[2rem] font-semibold leading-[1.08] tracking-tight md:text-4xl">
            {/* A birthday is said even on a cleared day. */}
            {holiday && isBirthday(today, birthday)
              ? holidayGreeting(today, birthday)
              : greetingOf({ date: today, time, sky: now?.sky, cleared, total: todays.length, holiday: holiday && holidayGreeting(today) })}
          </h1>
          {sun ? (
            <p className="flex min-h-11 items-center text-sm">{lines}</p>
          ) : (
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="pointer-events-auto -mx-2 flex min-h-11 items-center gap-1.5 rounded-md px-2 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {lines}
              <MapPin className="h-3 w-3 shrink-0 opacity-60" aria-hidden />
              <span className="sr-only">. {city ? "Today's sky and the city" : "Choose a city for the weather"}</span>
            </button>
          )}
        </header>
      </SkyScene>
      {open && orb && flying && <OrbFlight orb={orb} moon={moon} onLanded={landed} />}
      {open && (
        <SkySheet
          city={city}
          haze={haze}
          eclipse={eclipse}
          shower={shower?.text}
          weather={now}
          sun={sun}
          light={city ? sunOf(today, city.latitude, city.longitude, TWILIGHT) : null}
          tomorrow={sunTomorrow}
          yesterday={sunYesterday}
          timeZone={timezone}
          today={today}
          first={orb?.what}
          updatedAt={now ? dataUpdatedAt : undefined}
          onRefresh={refresh}
          refreshing={refreshing}
          refreshFailed={refreshFailed}
          onClose={() => {
            setRefreshFailed(false);
            setOpen(false);
            setOrb(null);
            setFlying(false);
          }}
        />
      )}
    </>
  );
}
