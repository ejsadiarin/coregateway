import { useState, type ReactNode } from "react";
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
  MoonStar,
  RefreshCw,
  Snowflake,
  Sun,
  SunDim,
  SunMedium,
  Sunrise,
  Sunset,
  type LucideIcon,
} from "lucide-react";
import { BottomSheet, Segmented } from "@/components/budget/ledger/bottom-sheet";
import { useMinute } from "@/hooks/use-clock";
import { SKY_WORDS, type Sky } from "@/lib/sky";
import { addDays } from "@/lib/daily";
import { midnightIn, moonLightAt, moonOf, nextPhase, phaseName } from "@/lib/moon";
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
  today,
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
  // Today's date (YYYY-MM-DD) in timeZone, for the moon's day.
  today: string;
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
          {sun && city && (
            <SkyBodies
              sun={sun}
              light={light}
              tomorrow={tomorrow}
              yesterday={yesterday}
              city={city}
              today={today}
              now={now}
              timeZone={timeZone}
            />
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
            ; the sun's and moon's times worked out on this device.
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

// Row is one line of the sun's or the moon's day: an icon, its name, and
// when. Passed rows are muted; the next one has its icon in the reminder
// colour.
function Row({
  icon,
  name,
  when,
  passed,
  next,
  note,
}: {
  icon: ReactNode;
  name: string;
  when: string;
  passed?: boolean;
  next?: boolean;
  note?: string;
}) {
  return (
    <li
      aria-current={next ? "time" : undefined}
      className={cn("flex min-h-10 items-center gap-3 text-sm", passed && "text-muted-foreground")}
    >
      <span
        className={cn("flex size-5 shrink-0 items-center justify-center", next ? "text-[var(--chart-4)]" : "text-muted-foreground")}
        aria-hidden
      >
        {icon}
      </span>
      <span className="flex-1">
        {name}
        {note && <span className="ml-2 text-xs text-[var(--chart-4)]">{note}</span>}
      </span>
      <span className="font-mono text-xs tabular-nums">{when}</span>
    </li>
  );
}

const SUN_ICONS: Record<string, LucideIcon> = {
  "First light": SunDim,
  Sunrise: Sunrise,
  "Golden hour": SunMedium,
  Sunset: Sunset,
  "Last light": MoonStar,
};

// SkyBodies is the sun's day or the moon's, switched at the top right; it
// opens on the moon between last light and first light.
function SkyBodies({
  sun,
  light,
  tomorrow,
  yesterday,
  city,
  today,
  now,
  timeZone,
}: {
  sun: SunDay;
  light: SunDay | null;
  tomorrow: SunDay | null;
  yesterday: SunDay | null;
  city: City;
  today: string;
  now: number;
  timeZone?: string;
}) {
  const day = light ?? sun;
  const dark = now < day.rise.getTime() || now >= day.set.getTime();
  const [body, setBody] = useState<"sun" | "moon">(dark ? "moon" : "sun");

  return (
    <section aria-labelledby="sky-body">
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 id="sky-body" className="text-sm font-medium">
          {body === "sun" ? "The sun" : "The moon"}
        </h3>
        <Segmented options={["sun", "moon"] as const} value={body} onChange={setBody} label="Sun or moon" className="w-36" />
      </div>
      {body === "sun" ? (
        <SunRows sun={sun} light={light} tomorrow={tomorrow} yesterday={yesterday} now={now} timeZone={timeZone} />
      ) : (
        <MoonRows city={city} today={today} now={now} timeZone={timeZone} />
      )}
    </section>
  );
}

// SunRows is the sun's day from first light to last light; once it is all
// past, tomorrow's sunrise is next.
function SunRows({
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
    <>
      <ul className="divide-y divide-border">
        {rows.map((r, i) => {
          const Icon = SUN_ICONS[r.name] ?? Sun;
          const under = !!r.until && r.at.getTime() <= now && now < r.until.getTime();
          return (
            <Row
              key={`${r.name}-${i}`}
              icon={<Icon className="h-4 w-4" />}
              name={r.name}
              note={under ? "now" : undefined}
              when={`${clockText(r.at, timeZone)}${r.until ? ` – ${clockText(r.until, timeZone)}` : ""}`}
              passed={i < next || next === -1}
              next={i === next}
            />
          );
        })}
        {next === -1 && tomorrow && (
          <Row icon={<Sunrise className="h-4 w-4" />} name="Sunrise tomorrow" when={clockText(tomorrow.rise, timeZone)} next />
        )}
      </ul>
      <p className="mt-2 text-xs text-muted-foreground">
        {length} of daylight{change && ` · ${change}`}
      </p>
    </>
  );
}

// MoonRows is the moon's day: when it rises and sets (in the order they
// come), its phase and how much is lit, and the next full and new moons.
function MoonRows({ city, today, now, timeZone }: { city: City; today: string; now: number; timeZone?: string }) {
  const day = moonOf(midnightIn(today, timeZone), city.latitude, city.longitude);
  const light = moonLightAt(new Date(now));
  const south = city.latitude < 0;
  const dated = (d: Date) => {
    const show = (zone?: string) =>
      new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: zone }).format(d);
    try {
      return `${show(timeZone)}, ${clockText(d, timeZone)}`;
    } catch {
      return `${show()}, ${clockText(d)}`;
    }
  };
  const crossings = [
    { name: "Moonrise", at: day.rise, up: true },
    { name: "Moonset", at: day.set, up: false },
  ].sort((a, b) => (a.at?.getTime() ?? Infinity) - (b.at?.getTime() ?? Infinity));
  const next = crossings.find((c) => c.at && c.at.getTime() > now);
  // Once both have passed, tomorrow's first is next.
  const later = next
    ? undefined
    : (() => {
        const t = moonOf(midnightIn(addDays(today, 1), timeZone), city.latitude, city.longitude);
        return [
          { name: "Moonrise tomorrow", at: t.rise, up: true },
          { name: "Moonset tomorrow", at: t.set, up: false },
        ]
          .filter((c): c is { name: string; at: Date; up: boolean } => !!c.at)
          .sort((a, b) => a.at.getTime() - b.at.getTime())[0];
      })();
  const ahead = [
    { name: "Full moon", at: nextPhase(new Date(now), 0.5), phase: 0.5 },
    { name: "New moon", at: nextPhase(new Date(now), 0), phase: 0 },
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
  const always = day.always === "up" ? "Up all day" : day.always === "down" ? "Down all day" : "–";

  return (
    <ul className="divide-y divide-border">
      {crossings.map((c) => (
        <Row
          key={c.name}
          icon={<HorizonMoon up={c.up} />}
          name={c.at ? c.name : `No ${c.name.toLowerCase()} today`}
          when={c.at ? clockText(c.at, timeZone) : always}
          passed={!c.at || c.at.getTime() <= now}
          next={c === next}
        />
      ))}
      {later && <Row icon={<HorizonMoon up={later.up} />} name={later.name} when={clockText(later.at, timeZone)} next />}
      <Row icon={<MoonPhase phase={light.phase} south={south} />} name={phaseName(light.phase)} when={`${Math.round(light.lit * 100)}% lit`} />
      {ahead.map((a) => (
        <Row key={a.name} icon={<MoonPhase phase={a.phase} south={south} />} name={a.name} when={dated(a.at)} />
      ))}
    </ul>
  );
}

// MoonPhase draws the moon as it looks: its dark disc, and the lit part
// bounded by the terminator, an ellipse across it. Lit on the right while
// it waxes, seen from the north; the other way round in the south.
function MoonPhase({ phase, south }: { phase: number; south?: boolean }) {
  const R = 7;
  const p = ((phase % 1) + 1) % 1;
  const waxing = p < 0.5;
  const rx = R * Math.abs(Math.cos(2 * Math.PI * p));
  const crescent = p < 0.25 || p > 0.75;
  // The limb, top to bottom, round the lit side; then the terminator back
  // up, bulging towards the lit side for a crescent, away for a gibbous.
  const limb = waxing ? 1 : 0;
  const term = waxing ? (crescent ? 0 : 1) : crescent ? 1 : 0;
  const lit = `M0 ${-R}A${R} ${R} 0 0 ${limb} 0 ${R}A${rx.toFixed(2)} ${R} 0 0 ${term} 0 ${-R}Z`;
  return (
    <svg viewBox="-8 -8 16 16" className="size-4" aria-hidden>
      <circle r={R} fill="currentColor" opacity="0.18" />
      <circle r={R} fill="none" stroke="currentColor" strokeOpacity="0.5" strokeWidth="1" />
      {p > 0.02 && p < 0.98 && <path d={lit} fill="currentColor" transform={south ? "scale(-1 1)" : undefined} />}
    </svg>
  );
}

// HorizonMoon is a half moon on the horizon with an arrow, up for moonrise
// and down for moonset, drawn as lucide's Sunrise and Sunset are.
function HorizonMoon({ up }: { up: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M2 22h20" />
      <path d="M17 18a5 5 0 0 0-10 0" />
      <path d="M13.5 18a3.5 3.5 0 0 0-4.6-3.3" />
      <path d="M12 2v6" />
      {up ? <path d="m9 5 3-3 3 3" /> : <path d="m9 5 3 3 3-3" />}
    </svg>
  );
}
