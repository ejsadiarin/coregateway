import { useId, useState } from "react";
import {
  Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, Droplet, Moon, Snowflake, Sun, type LucideIcon,
} from "lucide-react";
import { useSize } from "@/hooks/use-size";
import { monotonePath } from "@/lib/curve";
import { SKY_WORDS, type Sky } from "@/lib/sky";
import type { SunDay } from "@/lib/sun";
import type { Hour } from "@/lib/weather";

const HOUR = 3_600_000;
const ICONS: Record<Sky, LucideIcon> = {
  clear: Sun, cloud: Cloud, fog: CloudFog, drizzle: CloudDrizzle, rain: CloudRain, storm: CloudLightning, snow: Snowflake,
};

// Room at the plot's sides and above the curve, for the hour being read.
const PAD = 18;
const TOP = 34;

// HourCurve is the next twelve hours: the temperature as a curve that never
// passes a forecast value (monotonePath), and under it the chance of rain in
// each hour. It fills the height it is given. A finger or the mouse along it, or the arrow keys, reads an hour.
export function HourCurve({ hours, now, days, timeZone }: { hours: Hour[]; now: number; days: (SunDay | null)[]; timeZone?: string }) {
  const [box, { w, h: tall }] = useSize<HTMLDivElement>(358, 144);
  // The curve, then the chance of rain on a floor of its own.
  const floor = tall - 1;
  const rainTop = Math.min(56, Math.max(24, tall * 0.18));
  const lowest = floor - rainTop - 22;
  const shade = useId();
  const [picked, setPicked] = useState(0);
  const ahead = hours.filter((h) => h.at + HOUR > now).slice(0, 13);
  if (ahead.length < 2) return <p className="mt-2 text-sm text-muted-foreground">The hourly forecast shows once the weather is read again.</p>;

  const clock = (at: number) => {
    const show = (zone?: string) => new Intl.DateTimeFormat("en-US", { hour: "numeric", timeZone: zone }).format(at);
    try {
      return show(timeZone);
    } catch {
      return show();
    }
  };
  // The middle of the hour, or now once that is past, against the sun's day:
  // a clear hour after dark shows the moon.
  const up = (at: number) => days.some((d) => d && Math.max(at + HOUR / 2, now) >= d.rise.getTime() && Math.max(at + HOUR / 2, now) < d.set.getTime());
  const nameOf = (h: Hour) => (h.at <= now ? "Now" : clock(h.at));
  const said = (h: Hour) => `${nameOf(h)}: ${Math.round(h.temperature)}°, ${SKY_WORDS[h.sky]}${h.rain !== null ? `, ${h.rain}% chance of rain` : ""}`;

  const last = ahead.length - 1;
  const step = (w - PAD * 2) / last;
  const x = (i: number) => PAD + i * step;
  const temps = ahead.map((h) => h.temperature);
  const [low, high] = [Math.min(...temps), Math.max(...temps)];
  // An even day stays a nearly even line: at least 5° from top to bottom.
  const span = Math.max(5, high - low);
  const middle = (high + low) / 2;
  const y = (t: number) => (TOP + lowest) / 2 - ((t - middle) / span) * (lowest - TOP);
  const line = monotonePath(ahead.map((h, i) => ({ x: x(i), y: y(h.temperature) })));

  const at = Math.min(picked, last);
  const hour = ahead[at];
  // The high and the low are named on the curve, unless the hour being read
  // is on top of them or they round to the same.
  const ends = Math.round(high) === Math.round(low) ? [] : [temps.indexOf(high), temps.indexOf(low)];
  const wettest = ahead.reduce((best, h, i) => ((h.rain ?? 0) > (ahead[best].rain ?? 0) ? i : best), 0);
  const rainKnown = ahead.some((h) => h.rain !== null);
  const bar = Math.min(26, step * 0.62);
  const near = (clientX: number, left: number) => setPicked(Math.max(0, Math.min(last, Math.round((clientX - left - PAD) / step))));

  return (
    <div className="flex flex-1 flex-col">
      <ol className="sr-only">
        {ahead.map((h) => (
          <li key={h.at}>{said(h)}</li>
        ))}
      </ol>
      <div
        ref={box}
        data-testid="hour-curve"
        className="relative mt-1 h-36 min-h-36 rounded-lg md:h-44 lg:h-auto lg:flex-1 has-focus-visible:ring-2 has-focus-visible:ring-ring"
        onPointerMove={(e) => e.pointerType === "mouse" && near(e.clientX, e.currentTarget.getBoundingClientRect().left)}
        onPointerLeave={(e) => e.pointerType === "mouse" && setPicked(0)}
      >
        <svg width={w} height={tall} className="absolute inset-0 overflow-visible" aria-hidden>
          <defs>
            <linearGradient id={shade} x2="0" y2="1">
              <stop stopColor="var(--primary)" stopOpacity="0.28" />
              <stop offset="1" stopColor="var(--primary)" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={`${line}L${x(last)} ${lowest + 14}H${x(0)}Z`} fill={`url(#${shade})`} />
          <line x1={x(at)} x2={x(at)} y1={y(hour.temperature)} y2={floor} stroke="var(--muted-foreground)" strokeOpacity="0.45" strokeDasharray="2 3" />
          <path d={line} fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinecap="round" />
          {rainKnown && (
            <>
              <line x1={PAD - 8} x2={w - PAD + 8} y1={floor} y2={floor} stroke="var(--border)" />
              {ahead.map((h, i) => {
                const up = ((h.rain ?? 0) / 100) * rainTop;
                return up > 0 && <path key={h.at} d={column(x(i), floor, bar, Math.max(1.5, up))} fill="var(--chart-3)" opacity={i === at ? 1 : 0.6} />;
              })}
            </>
          )}
          {ends.map((i) => Math.abs(i - at) * step > 34 && (
            <text key={i} x={x(i)} y={y(temps[i]) + (temps[i] === high ? -9 : 17)} textAnchor="middle" className="fill-foreground font-mono text-[11px] tabular-nums">
              {Math.round(temps[i])}°
            </text>
          ))}
          <circle cx={x(at)} cy={y(hour.temperature)} r="5" fill="var(--primary)" stroke="var(--popover)" strokeWidth="2" />
        </svg>
        {/* The hour being read, over its point and kept within the plot. */}
        <div
          data-testid="hour-read"
          aria-hidden
          className="pointer-events-none absolute flex -translate-x-1/2 items-center gap-2 rounded-full bg-muted px-2.5 py-1 text-[11px] leading-none whitespace-nowrap tabular-nums"
          style={{ left: Math.max(68, Math.min(w - 68, x(at))), top: Math.max(0, y(hour.temperature) - 32) }}
        >
          <span className="text-muted-foreground">{nameOf(hour)}</span>
          <span className="font-semibold">{Math.round(hour.temperature)}°</span>
          {hour.rain !== null && (
            <span className="flex items-center gap-0.5">
              <Droplet className="size-2.5 text-[var(--chart-3)]" />
              {hour.rain}%
            </span>
          )}
        </div>
        <input
          type="range"
          min={0}
          max={last}
          value={at}
          onChange={(e) => setPicked(Number(e.target.value))}
          aria-label="Hour"
          aria-valuetext={said(hour)}
          className="absolute inset-y-0 h-full cursor-pointer appearance-none opacity-0 [touch-action:pan-y]"
          style={{ left: PAD - 8, width: w - PAD * 2 + 16 }}
        />
      </div>
      {/* Every third hour is named, with its sky. */}
      <div className="relative h-10" aria-hidden>
        {ahead.map((h, i) => {
          if (i % 3 !== 0) return null;
          const Icon = h.sky === "clear" && !up(h.at) ? Moon : ICONS[h.sky];
          return (
            <span key={h.at} className="absolute top-2 flex -translate-x-1/2 flex-col items-center gap-1" style={{ left: x(i) }}>
              <Icon className="size-4" strokeWidth={1.75} />
              <span className="font-mono text-[10px] leading-none whitespace-nowrap text-muted-foreground">{nameOf(h)}</span>
            </span>
          );
        })}
      </div>
      {rainKnown && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Droplet className="size-3 text-[var(--chart-3)]" aria-hidden />
          {(ahead[wettest].rain ?? 0) < 20 ? "Rain unlikely" : `Rain likeliest ${wettest === 0 ? "now" : `at ${clock(ahead[wettest].at)}`}, ${ahead[wettest].rain}%`}
        </p>
      )}
    </div>
  );
}

// column stands on the floor with its top rounded.
function column(middle: number, floor: number, wide: number, tall: number): string {
  const r = Math.min(3, tall, wide / 2);
  const left = middle - wide / 2;
  return `M${left} ${floor}v${-(tall - r)}q0 ${-r} ${r} ${-r}h${wide - r * 2}q${r} 0 ${r} ${r}v${tall - r}Z`;
}
