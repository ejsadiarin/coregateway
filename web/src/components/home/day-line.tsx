import type { ReactNode } from "react";
import { Sunrise, Sunset } from "lucide-react";
import { useMinute } from "@/hooks/use-clock";
import { LIGHT, SKY_TEXT, STAR } from "@/lib/sky-colors";
import { type SunDay, dayLineOf } from "@/lib/sun";

// The sun's path in small: a shallow arc over a horizon, sunrise on the
// left and sunset on the right. Its x runs straight along with t, so the sun
// sits at t of the width.
const W = 200;
const BASE = 26;
const TOP = -10;
const pointAt = (t: number) => ({ x: W * t, y: (1 - t) ** 2 * BASE + 2 * t * (1 - t) * TOP + t ** 2 * BASE });
const ARC = `M0 ${BASE}Q${W / 2} ${TOP} ${W} ${BASE}`;
// The part already travelled, cut from the arc where the sun is.
const travelled = (t: number) => {
  const end = pointAt(t);
  return `M0 ${BASE}Q${(W / 2) * t} ${BASE + (TOP - BASE) * t} ${end.x} ${end.y}`;
};

// DayLine sits under Home's sky, on the same dark ground: today's sunrise
// and sunset, where the sun is between them, and what comes next.
export function DayLine({ today, tomorrow, timeZone }: { today: SunDay; tomorrow: SunDay | null; timeZone?: string }) {
  const now = useMinute();
  const { through, caption } = dayLineOf(now, today, tomorrow);
  const clock = (d: Date) => {
    const show = (zone?: string) => new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone }).format(d);
    try {
      return show(timeZone);
    } catch {
      return show();
    }
  };
  const [rise, set] = [clock(today.rise), clock(today.set)];
  const golden = caption.startsWith("Golden");
  const sun = through === null ? null : pointAt(through);

  return (
    <div data-testid="day-line" className="px-4 pb-3 pt-0.5 md:px-6" style={{ color: SKY_TEXT }}>
      <p className="sr-only">
        Sunrise {rise}, sunset {set}. {caption}.
      </p>
      <div className="flex items-start gap-3" aria-hidden>
        <Time icon={<Sunrise className="h-3.5 w-3.5" style={{ color: LIGHT.dawn }} />} text={rise} />
        <div className="min-w-0 flex-1">
          <div className="relative h-8">
            <svg viewBox={`0 ${TOP - 4} ${W} ${BASE - TOP + 6}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
              <defs>
                <linearGradient id="day-travelled" gradientUnits="userSpaceOnUse" x1="0" x2={W} y1="0" y2="0">
                  <stop offset="0" stopColor={LIGHT.dawn} />
                  <stop offset="0.5" stopColor={LIGHT.sun} />
                  <stop offset="1" stopColor={LIGHT.dawn} />
                </linearGradient>
              </defs>
              <path d={`M-6 ${BASE}H${W + 6}`} stroke={STAR.line} strokeOpacity="0.22" vectorEffect="non-scaling-stroke" />
              <path
                d={ARC}
                fill="none"
                stroke={STAR.line}
                strokeOpacity={sun ? 0.5 : 0.3}
                strokeDasharray="1.5 4"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
              {sun && through! > 0 && (
                <path d={travelled(through!)} fill="none" stroke="url(#day-travelled)" strokeWidth="1.6" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              )}
            </svg>
            {sun && (
              <span
                className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
                style={{
                  left: `${(sun.x / W) * 100}%`,
                  top: `${((sun.y - (TOP - 4)) / (BASE - TOP + 6)) * 100}%`,
                  background: LIGHT.sun,
                  boxShadow: `0 0 10px 2px ${golden ? LIGHT.dawn : LIGHT.sun}`,
                }}
              />
            )}
          </div>
          <p
            className="mt-1 truncate text-center font-mono text-[10.5px] uppercase tracking-[0.14em]"
            style={{ color: golden ? LIGHT.sun : SKY_TEXT, opacity: golden ? 1 : 0.72 }}
          >
            {caption}
          </p>
        </div>
        <Time icon={<Sunset className="h-3.5 w-3.5" style={{ color: LIGHT.dawn }} />} text={set} end />
      </div>
    </div>
  );
}

function Time({ icon, text, end }: { icon: ReactNode; text: string; end?: boolean }) {
  const [hm, half] = text.split(" ");
  return (
    <div className={`flex shrink-0 flex-col gap-1 pt-0.5 ${end ? "items-end" : "items-start"}`}>
      {icon}
      <span className="font-mono text-[13px] tabular-nums leading-none">
        {hm}
        <span className="ml-0.5 text-[9.5px] opacity-70">{half}</span>
      </span>
    </div>
  );
}
