import { useMinute } from "@/hooks/use-clock";
import { LIGHT, SKY_TEXT, STAR } from "@/lib/sky-colors";
import { type SunDay, dayLineOf } from "@/lib/sun";

// The sun's path in small: a shallow arc over a horizon, sunrise on the
// left and sunset on the right. Its x runs straight along with t, so the sun
// sits at t of the width.
const W = 200;
const BASE = 16;
const TOP = -4;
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
    <div data-testid="day-line" className="px-4 pb-2.5 md:px-6" style={{ color: SKY_TEXT }}>
      <p className="sr-only">
        Sunrise {rise}, sunset {set}. {caption}.
      </p>
      <div className="flex items-start gap-2.5" aria-hidden>
        <Time text={rise} />
        <div className="min-w-0 flex-1">
          <div className="relative h-4">
            <svg viewBox={`0 ${TOP - 4} ${W} ${BASE - TOP + 6}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
              <defs>
                <linearGradient id="day-travelled" gradientUnits="userSpaceOnUse" x1="0" x2={W} y1="0" y2="0">
                  <stop offset="0" stopColor={LIGHT.dawn} />
                  <stop offset="0.5" stopColor={LIGHT.sun} />
                  <stop offset="1" stopColor={LIGHT.dawn} />
                </linearGradient>
              </defs>
              <path
                d={ARC}
                fill="none"
                stroke={STAR.line}
                strokeOpacity={sun ? 0.4 : 0.25}
                strokeDasharray="1 3.5"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
              {sun && through! > 0 && (
                <path d={travelled(through!)} fill="none" stroke="url(#day-travelled)" strokeWidth="1.2" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              )}
            </svg>
            {sun && (
              <span
                className="absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full"
                style={{
                  left: `${(sun.x / W) * 100}%`,
                  top: `${((sun.y - (TOP - 4)) / (BASE - TOP + 6)) * 100}%`,
                  background: LIGHT.sun,
                  boxShadow: `0 0 6px 1px ${golden ? LIGHT.dawn : LIGHT.sun}`,
                }}
              />
            )}
          </div>
          <p
            className="mt-0.5 truncate text-center font-mono text-[10px] uppercase tracking-[0.16em]"
            style={{ color: golden ? LIGHT.sun : SKY_TEXT, opacity: golden ? 0.9 : 0.6 }}
          >
            {caption}
          </p>
        </div>
        <Time text={set} />
      </div>
    </div>
  );
}

function Time({ text }: { text: string }) {
  const [hm, half] = text.split(" ");
  return (
    <span className="mt-[9px] shrink-0 font-mono text-[11px] tabular-nums leading-none opacity-80">
      {hm}
      <span className="ml-0.5 text-[8.5px] opacity-70">{half}</span>
    </span>
  );
}
