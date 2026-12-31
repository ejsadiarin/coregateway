import { Sunrise, Sunset } from "lucide-react";
import type { ReactNode } from "react";
import { useSize } from "@/hooks/use-size";
import { addDays } from "@/lib/daily";
import type { Cover } from "@/lib/eclipse";
import { midnightIn, moonOf, moonShown, moonWords, nextPhase, phaseName } from "@/lib/moon";
import { moonColour } from "@/lib/sky-colors";
import { type SunDay, GOLDEN, clockText, dayLineOf, lengthText } from "@/lib/sun";
import type { City } from "@/lib/weather";
import { cn } from "@/lib/utils";
import { BigMoon, MoonPhase } from "./moon-phase";

const DAY = 86_400_000;
export const CARD = "flex min-w-0 flex-col rounded-2xl border border-border p-4";

function Head({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <h3 className="text-sm font-medium">{title}</h3>
      <p className="truncate text-xs text-muted-foreground">{children}</p>
    </div>
  );
}

// SunCard is the sun's day as the line it follows from one midnight to the
// next, over the horizon by day and under it by night: where it is now, when
// it crosses, its golden hours in bold, and how long the light lasts.
// The arc fills the height it is given.
export function SunCard({
  sun,
  light,
  tomorrow,
  yesterday,
  now,
  timeZone,
  className,
}: {
  sun: SunDay;
  // First and last light: the sun 6° below the horizon.
  light: SunDay | null;
  tomorrow: SunDay | null;
  yesterday: SunDay | null;
  now: number;
  timeZone?: string;
  className?: string;
}) {
  const [box, { w, h }] = useSize<HTMLDivElement>(326, 116);
  // The horizon, and how far the sun goes over and under it.
  const horizon = Math.round(h * 0.73);
  const over = horizon - 14;
  const under = h - horizon - 10;
  const [rise, set] = [sun.rise.getTime(), sun.set.getTime()];
  const length = set - rise;
  // The sun's own midnight, so the arc stands in the middle wherever the
  // city is.
  const start = (rise + set) / 2 - DAY / 2;
  const x = (t: number) => ((t - start) / DAY) * w;
  const y = (t: number) => {
    if (t >= rise && t <= set) return horizon - Math.sin(((t - rise) / length) * Math.PI) * over;
    const into = t > set ? t - set : t + DAY - set;
    return horizon + Math.sin((into / (DAY - length)) * Math.PI) * under;
  };
  const path = (from: number, to: number) => {
    const n = Math.max(2, Math.ceil((to - from) / (DAY / 96)));
    return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n)
      .map((t, i) => `${i ? "L" : "M"}${x(t).toFixed(1)} ${y(t).toFixed(1)}`)
      .join("");
  };
  // Minutes either side of the sun's midnight belong to the day beside it.
  const at = start + (((now - start) % DAY) + DAY) % DAY;
  const day = now >= rise && now < set;
  const golden = Math.min(GOLDEN, length / 2);
  const morning = [rise, rise + golden] as const;
  const evening = [set - golden, set] as const;
  const span = ([a, b]: readonly [number, number]) => {
    const [from, to] = [clockText(new Date(a), timeZone), clockText(new Date(b), timeZone)];
    // "5:18 – 6:18 AM": the half of the day once, when it is the same.
    return `${from.slice(-2) === to.slice(-2) ? from.slice(0, -3) : from} – ${to}`;
  };

  return (
    <section aria-label="The sun" className={cn(CARD, className)}>
      <Head title="The sun">{dayLineOf(new Date(now), sun, tomorrow, yesterday).caption}</Head>
      <div ref={box} className="relative mt-2 h-29 min-h-29 md:h-36 lg:h-auto lg:flex-1">
        <svg width={w} height={h} className="absolute inset-0 overflow-visible" aria-hidden>
          <defs>
            <linearGradient id="sun-day" x2="0" y2="1">
              <stop stopColor="var(--primary)" stopOpacity="0.26" />
              <stop offset="1" stopColor="var(--primary)" stopOpacity="0.04" />
            </linearGradient>
          </defs>
          {/* The day so far, filled in. */}
          {at > rise && <path d={`${path(rise, Math.min(at, set))}L${x(Math.min(at, set))} ${horizon}Z`} fill="url(#sun-day)" />}
          <line x1="0" x2={w} y1={horizon} y2={horizon} stroke="var(--border)" />
          <g fill="none" strokeLinecap="round">
            <path d={path(start, start + DAY)} stroke="var(--muted-foreground)" strokeOpacity="0.45" strokeWidth="1.5" />
            {[morning, evening].map(([a, b]) => (
              <path key={a} d={path(a, b)} stroke="var(--primary)" strokeWidth="4" />
            ))}
          </g>
          {day ? (
            <g fill="var(--primary)">
              <circle data-testid="sun-now" cx={x(at)} cy={y(at)} r="13" opacity="0.22" />
              <circle data-orb="sun" cx={x(at)} cy={y(at)} r="7" stroke="var(--popover)" strokeWidth="2" />
            </g>
          ) : (
            <circle data-testid="sun-now" data-orb="sun" cx={x(at)} cy={y(at)} r="5" fill="var(--popover)" stroke="var(--primary)" strokeWidth="2" />
          )}
        </svg>
        <p className="absolute inset-x-0 text-center leading-tight" style={{ top: horizon - Math.max(42, over * 0.5) }}>
          <span className="block font-semibold tabular-nums md:text-lg lg:text-2xl">{lengthText(length)}</span>
          <span className="block text-[11px] text-muted-foreground">of daylight</span>
        </p>
      </div>
      <div className="flex justify-between">
        <Crossing icon={<Sunrise className="size-4" />} name="Sunrise" when={clockText(sun.rise, timeZone)} />
        <Crossing icon={<Sunset className="size-4" />} name="Sunset" when={clockText(sun.set, timeZone)} />
      </div>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-border pt-3 text-xs tabular-nums">
        <dt className="flex items-center gap-2 text-muted-foreground">
          <span className="h-1 w-3 rounded-full bg-[var(--primary)]" aria-hidden />
          Golden hours
        </dt>
        <dd className="text-right">
          <span className="whitespace-nowrap">{span(morning)}</span>, <span className="whitespace-nowrap">{span(evening)}</span>
        </dd>
        {light && (
          <>
            <dt className="text-muted-foreground">First and last light</dt>
            <dd className="text-right whitespace-nowrap">
              {clockText(light.rise, timeZone)}, {clockText(light.set, timeZone)}
            </dd>
          </>
        )}
      </dl>
    </section>
  );
}

function Crossing({ icon, name, when, note, next }: { icon: ReactNode; name: string; when: string; note?: string; next?: boolean }) {
  return (
    <p className="flex items-center gap-2 text-sm" aria-current={next ? "time" : undefined}>
      <span className={next ? "text-[var(--primary)]" : "text-muted-foreground"} aria-hidden>
        {icon}
      </span>
      <span className="sr-only">{name}</span>
      <span className="tabular-nums">{when}</span>
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
    </p>
  );
}

const STARS = [[14, 18, 1], [84, 14, 1.2], [90, 60, 0.9], [20, 84, 1.1], [74, 90, 0.8], [10, 52, 0.7]] as const;

// MoonCard is the moon as it looks from the city, on a patch of the theme's
// own sky: its phase, how much is lit and from where, when it next rises and
// sets, and the full and new moons to come.
export function MoonCard({ city, today, now, timeZone, haze = 0, shade, className }: { city: City; today: string; now: number; timeZone?: string; haze?: number; shade?: Cover | null; className?: string }) {
  const { phase, lit, facing, red } = moonShown(new Date(now), city.latitude, city.longitude, haze);
  const words = moonWords(new Date(now), city.latitude, city.longitude, timeZone, haze);
  const south = city.latitude < 0;
  // The next rise and set still to come: some days have only one of them.
  const days = [0, 1, 2].map((n) => moonOf(midnightIn(addDays(today, n), timeZone), city.latitude, city.longitude));
  const soonest = (of: "rise" | "set") => {
    const n = days.findIndex((d) => (d[of]?.getTime() ?? 0) > now);
    return n < 0 ? null : { of, at: days[n][of]!, note: n === 0 ? undefined : n === 1 ? "tomorrow" : "in two days" };
  };
  const crossings = [soonest("rise"), soonest("set")].filter((c) => c !== null).sort((a, b) => a.at.getTime() - b.at.getTime());
  const up = crossings.length > 0 ? crossings[0].of === "set" : days[0].always === "up";
  const ahead = ([0.5, 0] as const)
    .map((target) => ({ name: target ? "Full moon" : "New moon", phase: target, at: nextPhase(new Date(now), target) }))
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  const dated = (d: Date) => {
    const show = (zone?: string) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: zone }).format(d);
    try {
      return show(timeZone);
    } catch {
      return show();
    }
  };

  return (
    <section aria-label="The moon" className={cn(CARD, className)}>
      <Head title="The moon">{up ? "Up now" : "Below the horizon"}</Head>
      <div className="mt-3 flex flex-1 items-center gap-4">
        <svg viewBox="0 0 100 100" className="size-28 shrink-0 rounded-2xl lg:size-36" aria-hidden>
          <defs>
            <linearGradient id="moon-night" x2="0" y2="1">
              <stop stopColor="var(--sky-top)" />
              <stop offset="1" stopColor="var(--sky-low)" />
            </linearGradient>
          </defs>
          <rect width="100" height="100" fill="url(#moon-night)" />
          {STARS.map(([x, y, r]) => (
            <circle key={x} cx={x} cy={y} r={r} fill="var(--sky-light)" opacity="0.7" />
          ))}
          <g data-orb="moon" transform="translate(50 50) scale(1.1)">
            <BigMoon phase={phase} facing={facing} colour={moonColour(red, "var(--sky-light)")} shade={shade} />
          </g>
        </svg>
        <div className="min-w-0 space-y-1.5">
          <p className="leading-tight">
            <span className="block font-semibold">{phaseName(phase)}</span>
            <span className="block text-xs text-muted-foreground tabular-nums">{Math.round(lit * 100)}% lit</span>
          </p>
          {crossings.map((c, i) => (
            <Crossing
              key={c.of}
              icon={<HorizonMoon up={c.of === "rise"} />}
              name={c.of === "rise" ? "Moonrise" : "Moonset"}
              when={clockText(c.at, timeZone)}
              note={c.note}
              next={i === 0}
            />
          ))}
        </div>
      </div>
      {words && <p className="mt-3 text-xs text-pretty text-muted-foreground">{shade ? "The earth's shadow is on it, and turns it copper." : words}</p>}
      <ul className="mt-3 flex justify-between gap-3 border-t border-border pt-3 text-xs">
        {ahead.map((a) => (
          <li key={a.name} className="flex items-center gap-2">
            {/* On the sky's own colour: in ink on a light theme a full moon
                would look like a new one. */}
            <span className="shrink-0 rounded-full" style={{ background: "var(--sky-top)", color: "var(--sky-light)" }}>
              <MoonPhase phase={a.phase} south={south} className="size-6" />
            </span>
            <span className="leading-tight">
              <span className="block text-muted-foreground">{a.name}</span>
              <span className="block tabular-nums">{dated(a.at)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

// HorizonMoon is a half moon on the horizon with an arrow, up for moonrise
// and down for moonset, drawn as lucide's Sunrise and Sunset are.
function HorizonMoon({ up }: { up: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M2 22h20" />
      <path d="M17 18a5 5 0 0 0-10 0" />
      <path d="M13.5 18a3.5 3.5 0 0 0-4.6-3.3" />
      <path d="M12 2v6" />
      {up ? <path d="m9 5 3-3 3 3" /> : <path d="m9 5 3 3 3-3" />}
    </svg>
  );
}
