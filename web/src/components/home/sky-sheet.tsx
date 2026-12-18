import { useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  MapPin,
  Moon,
  RefreshCw,
  Snowflake,
  Sun,
  type LucideIcon,
} from "lucide-react";
import { BottomSheet } from "@/components/budget/ledger/bottom-sheet";
import { useMinute } from "@/hooks/use-clock";
import { SKY_WORDS, type Sky } from "@/lib/sky";
import { type SunDay, clockText, daylightChange, lengthText, sunMoments } from "@/lib/sun";
import { type City, type Hour, type Weather, OPEN_METEO } from "@/lib/weather";
import { cn } from "@/lib/utils";
import { CityPicker } from "./city-picker";

const HOUR = 3_600_000;

const ICONS: Record<Sky, LucideIcon> = {
  clear: Sun,
  cloud: Cloud,
  fog: CloudFog,
  drizzle: CloudDrizzle,
  rain: CloudRain,
  storm: CloudLightning,
  snow: Snowflake,
};

// SkySheet is Today's sky (coregateway#218), opened by a tap on Home's sky:
// the next twelve hours, the sun's day, and the city it is all for. With no
// city yet it opens on choosing one.
export function SkySheet({
  city,
  weather,
  sun,
  light,
  tomorrow,
  yesterday,
  timeZone,
  updatedAt,
  onRefresh,
  refreshing = false,
  refreshFailed = false,
  onClose,
}: {
  city: City | null;
  weather?: Weather;
  sun: SunDay | null;
  // First and last light: the sun 6° below the horizon.
  light: SunDay | null;
  tomorrow: SunDay | null;
  yesterday: SunDay | null;
  timeZone?: string;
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
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Today's sky</h2>
            {weather && (
              <p className="text-sm text-muted-foreground">
                {Math.round(weather.temperature)}° and {SKY_WORDS[weather.sky]} in {city?.name}
              </p>
            )}
          </div>
        )
      }
    >
      {choosing ? (
        <CityPicker onPick={onClose} />
      ) : (
        <>
          <Hours
            hours={weather?.hours}
            now={now}
            sun={sun}
            tomorrow={tomorrow}
            timeZone={timeZone}
            updatedAt={updatedAt}
            onRefresh={onRefresh}
            refreshing={refreshing}
            refreshFailed={refreshFailed}
          />
          {sun && (
            <SunDayList sun={sun} light={light} tomorrow={tomorrow} yesterday={yesterday} now={now} timeZone={timeZone} />
          )}
          {city && (
            <button
              type="button"
              onClick={() => setChoosing(true)}
              className="flex min-h-11 items-center gap-3 rounded-xl border border-border px-3 py-2 text-left outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{city.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{city.region}</span>
              </span>
              <span className="text-xs text-muted-foreground">Change city</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
            </button>
          )}
          <p className="text-[11px] text-muted-foreground">
            Forecast from{" "}
            <a href={OPEN_METEO} target="_blank" rel="noreferrer" className="underline underline-offset-2">
              Open-Meteo
            </a>
            ; the sun's times worked out on this device.
          </p>
        </>
      )}
    </BottomSheet>
  );
}

// Hours is the next twelve hours in a row that scrolls across: each hour's
// sky, temperature and chance of rain, the hour under way first as Now.
// Refresh beside the heading reads the weather again.
function Hours({
  hours,
  now,
  sun,
  tomorrow,
  timeZone,
  updatedAt,
  onRefresh,
  refreshing,
  refreshFailed,
}: {
  hours?: Hour[];
  now: number;
  sun: SunDay | null;
  tomorrow: SunDay | null;
  timeZone?: string;
  updatedAt?: number;
  onRefresh?: () => void;
  refreshing?: boolean;
  refreshFailed?: boolean;
}) {
  const ahead = (hours ?? []).filter((h) => h.at + HOUR > now).slice(0, 13);
  const label = (at: number) => {
    const show = (zone?: string) => new Intl.DateTimeFormat("en-US", { hour: "numeric", timeZone: zone }).format(at);
    try {
      return show(timeZone);
    } catch {
      return show();
    }
  };
  // The middle of the hour against the sun's day: a clear hour after dark
  // shows the moon.
  const up = (at: number) => {
    const mid = at + HOUR / 2;
    return [sun, tomorrow].some((d) => d && mid >= d.rise.getTime() && mid < d.set.getTime());
  };

  return (
    <section aria-labelledby="sky-hours">
      <div className="mb-2 flex items-center gap-1">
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
      {ahead.length === 0 ? (
        <p className="text-sm text-muted-foreground">The hourly forecast shows once the weather is read again.</p>
      ) : (
        <ol className="-mx-4 flex snap-x scroll-px-4 gap-1 overflow-x-auto overscroll-x-contain px-4 pb-1 [scrollbar-width:none]">
          {ahead.map((h, i) => {
            const Icon = h.sky === "clear" && !up(h.at) ? Moon : ICONS[h.sky];
            const name = i === 0 && h.at <= now ? "Now" : label(h.at);
            const rain = h.rain ?? 0;
            return (
              <li
                key={h.at}
                aria-label={`${name}: ${Math.round(h.temperature)}°, ${SKY_WORDS[h.sky]}${h.rain !== null ? `, ${h.rain}% chance of rain` : ""}`}
                className={cn(
                  "flex w-14 shrink-0 snap-start flex-col items-center gap-1.5 rounded-xl py-2",
                  name === "Now" && "bg-muted/60",
                )}
              >
                <span className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground" aria-hidden>
                  {name}
                </span>
                <Icon className="h-4 w-4" aria-hidden />
                <span className="font-mono text-sm tabular-nums" aria-hidden>
                  {Math.round(h.temperature)}°
                </span>
                <span className="flex w-8 flex-col items-center gap-1" aria-hidden>
                  <span className="relative h-1 w-full overflow-hidden rounded-full bg-border">
                    <span
                      className="absolute inset-y-0 left-0 rounded-full"
                      style={{ width: `${rain}%`, background: "var(--chart-3)" }}
                    />
                  </span>
                  <span className={cn("font-mono text-[10px] tabular-nums", rain >= 50 ? "text-foreground" : "text-muted-foreground")}>
                    {h.rain === null ? "–" : `${h.rain}%`}
                  </span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

// SunDayList is the sun's day as quiet rows, from first light to last light:
// what has passed is muted, and the next one is marked; once it is all
// past, tomorrow's sunrise is next.
function SunDayList({
  sun,
  light,
  tomorrow,
  yesterday,
  now,
  timeZone,
}: {
  sun: SunDay;
  light: SunDay | null;
  tomorrow: SunDay | null;
  yesterday: SunDay | null;
  now: number;
  timeZone?: string;
}) {
  const rows = sunMoments(sun, light);
  const next = rows.findIndex((r) => (r.until ?? r.at).getTime() > now);
  const length = lengthText(sun.set.getTime() - sun.rise.getTime());
  const change = daylightChange(sun, yesterday);

  return (
    <section aria-labelledby="sky-sun">
      <h3 id="sky-sun" className="mb-1 text-sm font-medium">
        The sun
      </h3>
      <ul className="divide-y divide-border">
        {rows.map((r, i) => {
          const under = !!r.until && r.at.getTime() <= now && now < r.until.getTime();
          return (
            <li
              key={`${r.name}-${i}`}
              aria-current={i === next ? "time" : undefined}
              className={cn("flex min-h-10 items-center gap-2 text-sm", i < next || next === -1 ? "text-muted-foreground" : "")}
            >
              <span
                className={cn("size-1.5 shrink-0 rounded-full", i === next ? "bg-[var(--chart-4)]" : "bg-transparent")}
                aria-hidden
              />
              <span className="flex-1">
                {r.name}
                {under && <span className="ml-2 text-xs text-[var(--chart-4)]">now</span>}
              </span>
              <span className="font-mono text-xs tabular-nums">
                {clockText(r.at, timeZone)}
                {r.until && ` – ${clockText(r.until, timeZone)}`}
              </span>
            </li>
          );
        })}
        {next === -1 && tomorrow && (
          <li aria-current="time" className="flex min-h-10 items-center gap-2 text-sm">
            <span className="size-1.5 shrink-0 rounded-full bg-[var(--chart-4)]" aria-hidden />
            <span className="flex-1">Sunrise tomorrow</span>
            <span className="font-mono text-xs tabular-nums">{clockText(tomorrow.rise, timeZone)}</span>
          </li>
        )}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">
        {length} of daylight{change && ` · ${change}`}
      </p>
    </section>
  );
}
