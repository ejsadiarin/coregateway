import { useLayoutEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Sunrise, Sunset } from "lucide-react";
import { minuteIn, useMinute } from "@/hooks/use-clock";
import { moonLightAt, moonShown, phaseName } from "@/lib/moon";
import type { Cover } from "@/lib/eclipse";
import { ECLIPSE, LIGHT, SKY_TEXT, STAR, moonColour } from "@/lib/sky-colors";
import { type SunDay, clockText, dayLineOf } from "@/lib/sun";
import type { City, Hour } from "@/lib/weather";
import { MoonPhase } from "./moon-phase";
import { RAIL, isWide } from "./sky-land";

// The sky's path in small (coregateway#226). By day the sun rides a shallow
// arc over the horizon, sunrise on the left and sunset on the right; by
// night the line dips below it, from the last sunset to the next sunrise,
// and the moon rides it in today's phase. x runs straight along with t.
const W = 200;
const H = 24;
type Curve = { base: number; ctrl: number };
const DAY: Curve = { base: 19, ctrl: -7 }; // apex at 6
const NIGHT: Curve = { base: 5, ctrl: 31 }; // lowest at 18
const pointAt = ({ base, ctrl }: Curve, t: number) => ({ x: W * t, y: (1 - t) ** 2 * base + 2 * t * (1 - t) * ctrl + t ** 2 * base });
const whole = ({ base, ctrl }: Curve) => `M0 ${base}Q${W / 2} ${ctrl} ${W} ${base}`;
// The part already travelled: the curve cut where the marker is.
const travelled = (c: Curve, t: number) => {
  const end = pointAt(c, t);
  return `M0 ${c.base}Q${(W / 2) * t} ${c.base + (c.ctrl - c.base) * t} ${end.x} ${end.y}`;
};

const HOUR = 3_600_000;

// hourMarks are the whole hours between two moments, on the clock of a
// timezone; every third one (12, 3, 6, 9) is named.
function hourMarks(from: Date, to: Date, timeZone?: string) {
  const past = minuteIn(timeZone, from);
  const first = from.getTime() - (from.getTime() % 60_000) + (60 - (past % 60)) * 60_000;
  const marks: { at: number; t: number; named: boolean }[] = [];
  for (let at = first; at < to.getTime(); at += HOUR) {
    marks.push({ at, t: (at - from.getTime()) / (to.getTime() - from.getTime()), named: Math.floor(minuteIn(timeZone, new Date(at)) / 60) % 3 === 0 });
  }
  return marks;
}

// DayLine sits under Home's sky, on the same dark ground: where the sun or
// the moon is between its two ends, and what comes next. On a wide screen it
// runs from edge to edge, the sun or moon right under the one in the sky,
// with the hours marked along it and the forecast on those to come.
export function DayLine({
  today,
  tomorrow,
  yesterday = null,
  timeZone,
  city,
  haze = 0,
  shade = null,
  hours = [],
}: {
  today: SunDay;
  tomorrow: SunDay | null;
  yesterday?: SunDay | null;
  timeZone?: string;
  // Where the moon is seen from.
  city?: City;
  // What reddens it besides its height (hazeOf), and the earth's shadow on it.
  haze?: number;
  shade?: Cover | null;
  hours?: Hour[];
}) {
  const now = useMinute();
  const reduce = useReducedMotion();
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(390);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setW(el.clientWidth || 390);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const wide = isWide(w);

  const line = dayLineOf(now, today, tomorrow, yesterday);
  const isDay = line.through !== null;
  const night = line.night;
  const golden = line.caption.startsWith("Golden");
  const moon = !night ? null : city ? moonShown(now, city.latitude, city.longitude, haze) : { ...moonLightAt(now), facing: undefined, red: 0 };

  const curve = isDay ? DAY : NIGHT;
  const t = isDay ? line.through! : (night?.through ?? null);
  const at = t === null ? null : pointAt(curve, t);
  const [from, to] = !isDay && night ? [night.from, night.to] : [today.rise, today.set];
  const [left, right] = [clockText(from, timeZone), clockText(to, timeZone)];
  const [first, last]: End[] = isDay || !night ? ["rise", "set"] : ["set", "rise"];
  const caption = moon ? `${line.caption} · ${phaseName(moon.phase)}` : line.caption;
  const ease = { duration: reduce ? 0 : 1.1, ease: [0.22, 1, 0.36, 1] as const };
  const captionLook = { color: golden ? LIGHT.sun : SKY_TEXT, opacity: golden ? 0.9 : wide ? 0.8 : 0.6 };

  const track = (
    <div data-testid="day-line-track" className={wide ? "absolute top-2.5 h-9" : "relative h-5 md:h-6"} style={wide ? { left: RAIL, right: RAIL } : undefined}>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
        <defs>
          <linearGradient id="day-travelled" gradientUnits="userSpaceOnUse" x1="0" x2={W} y1="0" y2="0">
            <stop offset="0" stopColor={LIGHT.dawn} />
            <stop offset="0.5" stopColor={LIGHT.sun} />
            <stop offset="1" stopColor={LIGHT.dawn} />
          </linearGradient>
        </defs>
        {/* the horizon the arc rises from, or dips under */}
        <line x1="0" x2={W} y1={curve.base} y2={curve.base} stroke={STAR.line} strokeOpacity={wide ? 0.2 : 0.12} vectorEffect="non-scaling-stroke" />
        <path
          d={whole(curve)}
          fill="none"
          stroke={STAR.line}
          strokeOpacity={at ? 0.4 : 0.25}
          strokeDasharray="1 3.5"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        {/* The part travelled is revealed left to right as Home opens:
            a clip, since a dash-drawn path breaks up on a stretched,
            non-scaling stroke. */}
        <clipPath id="day-line-reveal">
          <motion.rect
            key={isDay ? "day" : "night"}
            x="0"
            y="-4"
            height={H + 8}
            initial={reduce ? false : { width: 0 }}
            animate={{ width: at ? at.x : 0 }}
            transition={ease}
          />
        </clipPath>
        {t !== null && t > 0 && (
          <g clipPath="url(#day-line-reveal)">
            {/* What has passed, filled in between the arc and the horizon. */}
            {wide && <path d={`${whole(curve)}Z`} fill={isDay ? "url(#day-travelled)" : STAR.line} opacity="0.1" />}
            <path
              d={travelled(curve, t)}
              fill="none"
              stroke={isDay ? "url(#day-travelled)" : STAR.line}
              strokeOpacity={isDay ? 1 : wide ? 0.75 : 0.55}
              strokeWidth={wide ? 1.6 : 1.2}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        )}
      </svg>
      {wide &&
        hourMarks(from, to, timeZone).map((mark) => (
          <span
            key={mark.at}
            className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{
              left: `${mark.t * 100}%`,
              top: `${(pointAt(curve, mark.t).y / H) * 100}%`,
              width: mark.named ? 5 : 3,
              height: mark.named ? 5 : 3,
              background: t !== null && mark.t <= t ? (isDay ? LIGHT.sun : STAR.soft) : `color-mix(in srgb, ${STAR.line} 55%, var(--ground))`,
            }}
          />
        ))}
      {at && (
        <motion.span
          key={isDay ? "sun" : "moon"}
          data-testid={isDay ? "day-line-sun" : "day-line-moon"}
          className="absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center"
          initial={reduce ? false : { left: "0%", top: `${(curve.base / H) * 100}%`, opacity: 0 }}
          animate={{ left: `${(at.x / W) * 100}%`, top: `${(at.y / H) * 100}%`, opacity: 1 }}
          transition={ease}
        >
          {isDay ? (
            <span
              className={`block rounded-full ${wide ? "size-4" : "size-2.5"}`}
              style={{ background: LIGHT.sun, boxShadow: `0 0 8px 2px ${golden ? LIGHT.dawn : LIGHT.sun}` }}
            />
          ) : (
            // On a wide line the moon hides the line and the hours behind it.
            <span className={wide ? "rounded-full bg-[var(--ground)]" : undefined} style={{ color: shade && shade.amount > 0.9999 ? ECLIPSE.copper : moonColour(moon!.red, LIGHT.moon), filter: `drop-shadow(0 0 4px ${STAR.glow}66)` }}>
              <MoonPhase phase={moon!.phase} facing={moon!.facing} className={wide ? "size-5.5" : "size-3.5"} />
            </span>
          )}
        </motion.span>
      )}
    </div>
  );

  // The caption goes along under the sun or moon, and the hours it would
  // cover give way to it. Its letters are 7.7px wide.
  const long = w - RAIL * 2;
  const half = (caption.length * 7.7) / 2;
  const captionAt = Math.min(long - half, Math.max(half, (t ?? 0.5) * long));

  return (
    <div ref={box} data-testid="day-line" className={wide ? "relative h-20" : "px-4 pb-2.5 md:px-6"} style={{ color: SKY_TEXT }}>
      <p className="sr-only">
        {isDay || !night ? `Sunrise ${left}, sunset ${right}.` : `Sunset ${left}, sunrise ${right}.`} {caption}.
      </p>
      {wide ? (
        <div aria-hidden>
          <WideEnd text={left} end={first} />
          {track}
          <div className="absolute top-13 h-4 whitespace-nowrap font-mono text-[11px] leading-4 tabular-nums" style={{ left: RAIL, right: RAIL }}>
            <motion.span
              className="absolute -translate-x-1/2 tracking-[0.1em]"
              style={captionLook}
              initial={reduce ? false : { left: half, opacity: 0 }}
              animate={{ left: captionAt, opacity: captionLook.opacity }}
              transition={ease}
            >
              {caption}
            </motion.span>
            {hourMarks(from, to, timeZone).map((mark) => {
              const x = mark.t * long;
              if (!mark.named || Math.abs(x - captionAt) < half + 52 || x < 24 || x > long - 24) return null;
              const read = mark.at > now.getTime() ? hours.find((h) => Math.abs(h.at - mark.at) < HOUR / 2) : undefined;
              return (
                <span key={mark.at} data-testid="day-line-hour" className="absolute -translate-x-1/2" style={{ left: x }}>
                  <span className="opacity-60">{clockText(new Date(mark.at), timeZone).replace(":00", "")}</span>
                  {read && <span className="ml-1.5 opacity-90">{Math.round(read.temperature)}°</span>}
                </span>
              );
            })}
          </div>
          <WideEnd text={right} end={last} right />
        </div>
      ) : (
        <div className="mx-auto flex max-w-2xl items-start gap-2.5" aria-hidden>
          <NarrowEnd text={left} end={first} />
          <div className="min-w-0 flex-1">
            {track}
            <p className="mt-0.5 truncate text-center font-mono text-[10px] uppercase tracking-[0.05em] sm:tracking-[0.16em]" style={captionLook}>
              {caption}
            </p>
          </div>
          <NarrowEnd text={right} end={last} />
        </div>
      )}
    </div>
  );
}

// An end of the line: sunrise or sunset, and when.
type End = "rise" | "set";
const ICON = { rise: Sunrise, set: Sunset };
const TINT = { rise: LIGHT.dawn, set: STAR.line };

function NarrowEnd({ text, end }: { text: string; end: End }) {
  const [hm, half] = text.split(" ");
  const Icon = ICON[end];
  return (
    <span className="flex shrink-0 flex-col items-center gap-1 font-mono text-[11px] tabular-nums leading-none opacity-80">
      <Icon className="size-3.5 opacity-80" strokeWidth={1.75} style={{ color: TINT[end] }} />
      <span>
        {hm}
        <span className="ml-0.5 text-[8.5px] opacity-70">{half}</span>
      </span>
    </span>
  );
}

function WideEnd({ text, end, right = false }: { text: string; end: End; right?: boolean }) {
  const Icon = ICON[end];
  return (
    <span className={`absolute top-0 flex h-full items-center gap-2.5 ${right ? "right-6 flex-row-reverse text-right" : "left-6"}`}>
      <Icon className="size-5 shrink-0" strokeWidth={1.6} style={{ color: TINT[end] }} />
      <span className="leading-tight">
        <span className="block text-xs opacity-65">{end === "rise" ? "Sunrise" : "Sunset"}</span>
        <span className="block whitespace-nowrap text-sm tabular-nums">{text}</span>
      </span>
    </span>
  );
}
