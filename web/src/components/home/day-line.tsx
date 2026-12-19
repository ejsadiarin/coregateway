import { motion, useReducedMotion } from "motion/react";
import { Sunrise, Sunset } from "lucide-react";
import { useMinute } from "@/hooks/use-clock";
import { moonLightAt, phaseName } from "@/lib/moon";
import { LIGHT, SKY_TEXT, STAR } from "@/lib/sky-colors";
import { type SunDay, clockText, dayLineOf } from "@/lib/sun";
import { MoonPhase } from "./moon-phase";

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

// DayLine sits under Home's sky, on the same dark ground: where the sun or
// the moon is between its two ends, and what comes next.
export function DayLine({
  today,
  tomorrow,
  yesterday = null,
  timeZone,
  south,
}: {
  today: SunDay;
  tomorrow: SunDay | null;
  yesterday?: SunDay | null;
  timeZone?: string;
  south?: boolean;
}) {
  const now = useMinute();
  const reduce = useReducedMotion();
  const line = dayLineOf(now, today, tomorrow, yesterday);
  const isDay = line.through !== null;
  const night = line.night;
  const golden = line.caption.startsWith("Golden");
  const moon = night ? moonLightAt(now) : null;

  const curve = isDay ? DAY : NIGHT;
  const t = isDay ? line.through! : (night?.through ?? null);
  const at = t === null ? null : pointAt(curve, t);
  const [from, to] = !isDay && night ? [night.from, night.to] : [today.rise, today.set];
  const [left, right] = [clockText(from, timeZone), clockText(to, timeZone)];
  const caption = moon ? `${line.caption} · ${phaseName(moon.phase)}` : line.caption;
  const ease = { duration: reduce ? 0 : 1.1, ease: [0.22, 1, 0.36, 1] as const };

  return (
    <div data-testid="day-line" className="px-4 pb-2.5 md:px-6" style={{ color: SKY_TEXT }}>
      <p className="sr-only">
        {isDay || !night ? `Sunrise ${left}, sunset ${right}.` : `Sunset ${left}, sunrise ${right}.`} {caption}.
      </p>
      <div className="mx-auto flex max-w-2xl items-start gap-2.5" aria-hidden>
        <End text={left} icon={isDay || !night ? "rise" : "set"} />
        <div className="min-w-0 flex-1">
          <div data-testid="day-line-track" className="relative h-5 md:h-6">
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
              <defs>
                <linearGradient id="day-travelled" gradientUnits="userSpaceOnUse" x1="0" x2={W} y1="0" y2="0">
                  <stop offset="0" stopColor={LIGHT.dawn} />
                  <stop offset="0.5" stopColor={LIGHT.sun} />
                  <stop offset="1" stopColor={LIGHT.dawn} />
                </linearGradient>
              </defs>
              {/* the horizon the arc rises from, or dips under */}
              <line x1="0" x2={W} y1={curve.base} y2={curve.base} stroke={STAR.line} strokeOpacity="0.12" vectorEffect="non-scaling-stroke" />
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
                <path
                  d={travelled(curve, t)}
                  clipPath="url(#day-line-reveal)"
                  fill="none"
                  stroke={isDay ? "url(#day-travelled)" : STAR.line}
                  strokeOpacity={isDay ? 1 : 0.55}
                  strokeWidth="1.2"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              )}
            </svg>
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
                    className="block size-2.5 rounded-full"
                    style={{ background: LIGHT.sun, boxShadow: `0 0 8px 2px ${golden ? LIGHT.dawn : LIGHT.sun}` }}
                  />
                ) : (
                  <span style={{ color: LIGHT.moon, filter: `drop-shadow(0 0 4px ${STAR.glow}66)` }}>
                    <MoonPhase phase={moon!.phase} south={south} className="size-3.5" />
                  </span>
                )}
              </motion.span>
            )}
          </div>
          <p
            className="mt-0.5 truncate text-center font-mono text-[10px] uppercase tracking-[0.16em]"
            style={{ color: golden ? LIGHT.sun : SKY_TEXT, opacity: golden ? 0.9 : 0.6 }}
          >
            {caption}
          </p>
        </div>
        <End text={right} icon={isDay || !night ? "set" : "rise"} />
      </div>
    </div>
  );
}

// End is one end of the line: sunrise or sunset, and when.
function End({ text, icon }: { text: string; icon: "rise" | "set" }) {
  const [hm, half] = text.split(" ");
  const Icon = icon === "rise" ? Sunrise : Sunset;
  return (
    <span className="flex shrink-0 flex-col items-center gap-1 font-mono text-[11px] tabular-nums leading-none opacity-80">
      <Icon className="size-3.5 opacity-80" strokeWidth={1.75} style={{ color: icon === "rise" ? LIGHT.dawn : STAR.line }} />
      <span>
        {hm}
        <span className="ml-0.5 text-[8.5px] opacity-70">{half}</span>
      </span>
    </span>
  );
}
