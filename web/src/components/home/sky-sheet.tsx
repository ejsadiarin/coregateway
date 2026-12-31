import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, MapPin, RefreshCw } from "lucide-react";
import { BottomSheet } from "@/components/budget/ledger/bottom-sheet";
import { useMinute } from "@/hooks/use-clock";
import { useNextEclipses } from "@/hooks/use-eclipse";
import type { EclipseNow } from "@/lib/eclipse";
import { nextShower } from "@/lib/meteors";
import { type SunDay, clockText } from "@/lib/sun";
import { type City, type Weather, OPEN_METEO } from "@/lib/weather";
import { cn } from "@/lib/utils";
import { CityPicker } from "./city-picker";
import { HourCurve } from "./hour-curve";
import { CARD, MoonCard, SunCard } from "./sky-bodies";
import { SkyNow } from "./sky-now";

// SkySheet is Today's sky (coregateway#218, #254), opened by a tap on Home's
// day line. It is drawn, to be read at a glance: the weather now, the next
// twelve hours as a curve, the sun's day as its arc and the moon as it looks.
// With no city yet it opens on choosing one. Opened from the sun or moon, a
// phone puts that one's card right under the weather.
export function SkySheet({
  city,
  haze = 0,
  eclipse = null,
  shower,
  weather,
  sun,
  light,
  tomorrow,
  yesterday,
  timeZone,
  today,
  first,
  updatedAt,
  onRefresh,
  refreshing = false,
  refreshFailed = false,
  onClose,
}: {
  city: City | null;
  // What reddens the moon besides its height (hazeOf), and the eclipse on now.
  haze?: number;
  eclipse?: EclipseNow | null;
  // Tonight's meteor shower, in words.
  shower?: string;
  weather?: Weather;
  sun: SunDay | null;
  // First and last light: the sun 6° below the horizon.
  light: SunDay | null;
  tomorrow: SunDay | null;
  yesterday: SunDay | null;
  timeZone?: string;
  // Today's date (YYYY-MM-DD) in timeZone, for the moon's day.
  today: string;
  // The sun or moon that was tapped to open it.
  first?: "sun" | "moon";
  // When the weather shown was read (ms), and reading it again now.
  updatedAt?: number;
  onRefresh?: () => void;
  refreshing?: boolean;
  refreshFailed?: boolean;
  onClose: () => void;
}) {
  const [choosing, setChoosing] = useState(city === null);
  const now = useMinute().getTime();

  return (
    <BottomSheet
      open
      // Each size of screen has its own layout (coregateway#254): a phone
      // one column; a tablet now beside the moon, over the hours and the sun;
      // a desktop two columns, the wider one the hours over the sun.
      wide={choosing ? undefined : "desktop"}
      className={
        choosing
          ? undefined
          : "today-sky md:w-[min(720px,calc(100vw-3rem))] lg:top-[max(1.5rem,5dvh)] lg:max-h-[calc(100dvh-max(1.5rem,5dvh)-1.5rem)] lg:w-[min(1160px,calc(100vw-4rem))]"
      }
      onOpenChange={(open) => !open && onClose()}
      title={choosing ? "Weather" : "Today's sky"}
      description={choosing ? "The city whose weather Home shows" : `The next hours and the sun's day in ${city?.name}`}
      header={
        choosing ? (
          <div className="flex items-center gap-1">
            {city && (
              <button
                type="button"
                aria-label="Back to today's sky"
                onClick={() => setChoosing(false)}
                className="-ml-2 inline-flex size-11 items-center justify-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:size-8"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden />
              </button>
            )}
            <h2 className="text-xl font-semibold tracking-tight">Weather for</h2>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <h2 className="shrink-0 text-xl font-semibold tracking-tight">Today's sky</h2>
            {city && (
              <button
                type="button"
                aria-label={`Change city, now ${city.name}`}
                onClick={() => setChoosing(true)}
                className="-my-1 flex min-h-11 min-w-0 items-center gap-1.5 rounded-full px-2 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring md:min-h-9"
              >
                <MapPin className="size-3.5 shrink-0" aria-hidden />
                <span className="truncate">{city.name}</span>
                <ChevronRight className="size-3.5 shrink-0" aria-hidden />
              </button>
            )}
          </div>
        )
      }
    >
      {choosing ? (
        <CityPicker onPick={onClose} />
      ) : (
        <>
          <div
            className={cn(
              "grid shrink-0 grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-4",
              // As tall as the screen allows, the drawings growing into it.
              weather && "lg:h-[min(680px,calc(100dvh-15.25rem))] lg:min-h-min lg:grid-rows-[minmax(min-content,1fr)_minmax(min-content,1fr)]",
            )}
          >
            {weather && city && <SkyNow weather={weather} city={city} now={now} sun={sun} haze={haze} eclipse={eclipse} className="h-44 max-md:order-1 md:h-auto md:min-h-56 lg:order-1" />}
            <section
              aria-labelledby="sky-hours"
              className={cn(CARD, "max-md:order-3 max-md:rounded-none max-md:border-0 max-md:px-0 max-md:py-2 md:order-3 md:col-span-2 lg:order-2", weather && "lg:col-span-1")}
            >
              <div className="flex items-center gap-1">
                <h3 id="sky-hours" className="text-sm font-medium">
                  Next 12 hours
                </h3>
                {onRefresh && (
                  <button
                    type="button"
                    onClick={onRefresh}
                    disabled={refreshing}
                    aria-label={refreshing ? "Refreshing the weather" : "Refresh the weather"}
                    className="-my-2 inline-flex size-11 items-center justify-center rounded-full text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 md:size-8"
                  >
                    <RefreshCw className={cn("h-3.5 w-3.5", refreshing && "animate-spin motion-reduce:animate-none")} aria-hidden />
                  </button>
                )}
                <span role="status" className={cn("ml-auto text-[11px]", refreshFailed ? "text-destructive" : "text-muted-foreground")}>
                  {refreshing
                    ? "Reading…"
                    : refreshFailed
                      ? "Couldn't refresh. Try again"
                      : updatedAt
                        ? `Updated ${clockText(new Date(updatedAt), timeZone)}`
                        : ""}
                </span>
              </div>
              <HourCurve hours={weather?.hours ?? []} now={now} days={[sun, tomorrow]} timeZone={timeZone} />
            </section>
            {sun && city && (
              <SunCard
                sun={sun}
                light={light}
                tomorrow={tomorrow}
                yesterday={yesterday}
                now={now}
                timeZone={timeZone}
                className={cn("md:order-4 lg:order-4", first === "sun" ? "max-md:order-2" : "max-md:order-4", weather ? "md:col-span-2 lg:col-span-1" : "md:max-lg:order-2")}
              />
            )}
            {city && <MoonCard city={city} today={today} now={now} timeZone={timeZone} haze={haze} shade={eclipse?.body === "moon" ? eclipse.here : null} className={cn("md:order-2 lg:order-3", first === "moon" ? "max-md:order-2" : "max-md:order-5")} />}
          </div>
          <div className="flex shrink-0 flex-col gap-2 text-[11px] text-muted-foreground lg:flex-row lg:flex-wrap lg:gap-x-6 lg:gap-y-1">
            {city && <Ahead city={city} eclipse={eclipse} shower={shower} timeZone={timeZone} />}
            <p>
              Forecast from{" "}
              <a href={OPEN_METEO} target="_blank" rel="noreferrer" className="underline underline-offset-2">
                Open-Meteo
              </a>
              ; the sun and moon worked out on this device.
            </p>
          </div>
        </>
      )}
    </BottomSheet>
  );
}

// Ahead is a line for the eclipse or meteor shower going on, and for the
// next: of the sun, of the moon, and the next shower. Its room is kept while they are worked out.
function Ahead({ city, eclipse, shower, timeZone }: { city: City; eclipse: EclipseNow | null; shower?: string; timeZone?: string }) {
  const next = useNextEclipses(city, timeZone);
  const meteors = useMemo(() => nextShower(Date.now(), city, timeZone), [city, timeZone]);
  return (
    <ul aria-label="Eclipses and meteors" className="flex min-h-14 flex-col gap-1 lg:min-h-4 lg:flex-row lg:flex-wrap lg:gap-x-6">
      {eclipse && (
        <li className="text-foreground">
          {eclipse.text}.{eclipse.body === "sun" && eclipse.here && " Never look at it without eclipse glasses."}
        </li>
      )}
      {shower && <li className="text-foreground">{shower}. City lights hide most.</li>}
      {!shower && meteors && <li>{meteors}</li>}
      {next?.filter((e) => e.body !== eclipse?.body).map((e) => <li key={e.body}>{e.text}</li>)}
    </ul>
  );
}
