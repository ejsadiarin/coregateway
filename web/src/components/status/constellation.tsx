import { type KeyboardEvent, type PointerEvent, useMemo } from "react";
import { useInView } from "motion/react";
import { format } from "date-fns";
import { useSize } from "@/hooks/use-size";
import { type DayStar, fullMonth, nearest, starsOf } from "@/lib/constellation";
import { NIGHT, SKY_TEXT, STAR } from "@/lib/sky-colors";
import type { QuestSummary } from "@/types/quest";
import { ChartSky } from "./chart-sky";

const DRAWS_IN = 1.6;

const dayName = (date: string) => format(new Date(`${date}T12:00:00`), "EEE d MMM");
const said = (s: DayStar) => `${dayName(s.date)}: ${s.cleared} of ${s.scheduled} cleared`;

// glint is a four-pointed star around 0,0.
const glint = (r: number) => {
  const q = r * 0.13;
  return `M0 ${-r}L${q} ${-q}L${r} 0L${q} ${q}L0 ${r}L${-q} ${q}L${-r} 0L${-q} ${-q}Z`;
};

// Constellation is the last 30 days as a night sky. It draws itself in from
// left to right, then twinkles; tapping it, or the arrow keys, says what a
// day was. Its motion is CSS (app.css .sky-*), which stops while it is off
// screen and never starts with reduced motion.
export function Constellation({
  days,
  picked,
  onPick,
  children,
}: {
  days: QuestSummary["days"];
  // The day being read; the last one until another is picked.
  picked: string | null;
  onPick: (date: string) => void;
  children?: React.ReactNode;
}) {
  const [box, { w, h }] = useSize<HTMLDivElement>(390, 352);
  const seen = useInView(box);
  const stars = useMemo(() => starsOf(days), [days]);
  const found = picked ? stars.findIndex((s) => s.date === picked) : -1;
  const at = found >= 0 ? found : Math.max(0, stars.length - 1);
  const star = stars[at] as DayStar | undefined;
  const whole = fullMonth(stars);
  // The stars keep under the words and over the ridge.
  const top = 88;
  const px = (s: DayStar) => ({ x: s.x * w, y: top + s.y * (h - top - 72) });

  const pick = (e: PointerEvent<HTMLDivElement>) => {
    if (stars.length === 0) return;
    const r = e.currentTarget.getBoundingClientRect();
    onPick(stars[nearest(stars, (e.clientX - r.left) / r.width)].date);
  };
  const key = (e: KeyboardEvent) => {
    const to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 0, End: stars.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    onPick(stars[Math.min(stars.length - 1, Math.max(0, to))].date);
  };

  const line = stars.map((s, i) => `${i ? "L" : "M"}${px(s).x.toFixed(1)} ${px(s).y.toFixed(1)}`).join("");

  return (
    <div
      ref={box}
      data-still={!seen || undefined}
      className="sky relative isolate h-88 touch-pan-y overflow-hidden md:h-108"
      style={{ color: SKY_TEXT, background: `linear-gradient(${NIGHT.top}, ${NIGHT.middle} 55%, ${NIGHT.bottom})` }}
    >
      <svg viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 size-full" aria-hidden>
        <defs>
          <radialGradient id="star-glow">
            <stop offset="0" stopColor={STAR.glow} stopOpacity="0.55" />
            <stop offset="0.35" stopColor={STAR.glow} stopOpacity="0.16" />
            <stop offset="1" stopColor={STAR.glow} stopOpacity="0" />
          </radialGradient>
        </defs>
        <ChartSky w={w} h={h} date={days.at(-1)?.date ?? ""} />
        {stars.length > 1 && (
          <path
            key={`line-${stars.length}`}
            d={line}
            pathLength={1}
            className="sky-draw"
            fill="none"
            stroke={whole ? STAR.glow : STAR.line}
            strokeOpacity={whole ? 0.9 : 0.42}
            strokeWidth={whole ? 1.6 : 1}
            strokeLinejoin="round"
            style={{ animationDuration: `${DRAWS_IN}s`, filter: whole ? `drop-shadow(0 0 6px ${STAR.glow})` : undefined }}
          />
        )}
        {stars.map((s) => {
          const { x, y } = px(s);
          const bright = s.share >= 1;
          return (
            <g key={s.date} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
              <g className="sky-arrive" style={{ animationDelay: `${s.x * DRAWS_IN}s` }}>
                {s.share > 0 && <circle r={s.size * (bright ? 6.5 : 4.5)} fill="url(#star-glow)" opacity={0.35 + s.share * 0.65} />}
                {bright && (
                  <path
                    className="sky-glitter"
                    d={glint(s.size * 3.6)}
                    fill={STAR.bright}
                    style={{ animationDelay: `${-s.delay}s`, animationDuration: `${s.beat}s` }}
                  />
                )}
                <circle
                  className="sky-twinkle"
                  r={s.size}
                  fill={s.share > 0 ? STAR.bright : STAR.soft}
                  opacity={s.share > 0 ? 1 : 0.55}
                  style={{ animationDelay: `${-s.delay}s`, animationDuration: `${s.beat}s` }}
                />
              </g>
              {star === s && <path d={`M0 ${s.size + 11}V${(h - 60 - y).toFixed(1)}`} stroke={STAR.bright} strokeOpacity="0.35" strokeDasharray="1 5" />}
              {star === s && <circle r={s.size + 7} fill="none" stroke={STAR.bright} strokeOpacity="0.85" strokeWidth="1.2" />}
            </g>
          );
        })}
      </svg>
      <div className="pointer-events-none relative z-10 p-4 md:p-6">{children}</div>
      {star && (
        <>
          <div
            role="slider"
            tabIndex={0}
            aria-label="Day"
            aria-valuemin={0}
            aria-valuemax={stars.length - 1}
            aria-valuenow={at}
            aria-valuetext={said(star)}
            onPointerDown={pick}
            onPointerMove={(e) => e.buttons > 0 && pick(e)}
            onKeyDown={key}
            className="absolute inset-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          />
          <p className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-between gap-4 p-4 text-sm md:px-6">
            <span>{dayName(star.date)}</span>
            <span className="font-mono tabular-nums">
              {star.cleared} of {star.scheduled} cleared
            </span>
          </p>
        </>
      )}
    </div>
  );
}
