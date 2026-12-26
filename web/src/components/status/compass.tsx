import { motion, useInView, useReducedMotion } from "motion/react";
import { useRef } from "react";
import { percent } from "@/lib/quest-history";
import { areaLabel } from "@/lib/quests";
import type { QuestArea, QuestSummary } from "@/types/quest";

const R = 74;
// The narrow waist between two arms.
const WAIST = 9;
const ARMS: { area: QuestArea; x: number; y: number }[] = [
  { area: "body", x: 0, y: -1 },
  { area: "voice", x: 1, y: 0 },
  { area: "mind", x: 0, y: 1 },
  { area: "craft", x: -1, y: 0 },
];

// Compass is the four areas of life as a four-pointed star: each arm reaches
// as far as that area was cleared.
export function Compass({ areas }: { areas: QuestSummary["areas"] }) {
  const box = useRef<HTMLDivElement>(null);
  const seen = useInView(box, { once: true, margin: "-40px" });
  const reduce = useReducedMotion();
  const arms = ARMS.map((a) => {
    const found = areas.find((x) => x.area === a.area);
    const reach = found?.scheduled ? WAIST + (found.cleared / found.scheduled) * (R - WAIST) : WAIST;
    return { ...a, found, reach };
  });
  const star = arms
    .map(({ x, y, reach }, i) => {
      const next = arms[(i + 1) % 4];
      return `${i ? "L" : "M"}${(x * reach).toFixed(1)} ${(y * reach).toFixed(1)}L${(x + next.x) * WAIST * 0.72} ${(y + next.y) * WAIST * 0.72}`;
    })
    .join("");
  const label = (i: number) => {
    const { area, found } = arms[i];
    return (
      <p className="leading-tight">
        <span className="block text-sm text-muted-foreground">{areaLabel(area)}</span>
        {found?.scheduled ? (
          <>
            <span className="block text-xl font-semibold tabular-nums tracking-tight">{percent(found)}%</span>
            <span className="block text-xs whitespace-nowrap tabular-nums text-muted-foreground">
              {found.cleared} of {found.scheduled}
              <span className="sr-only"> cleared</span>
            </span>
          </>
        ) : (
          <span className="block text-xs text-muted-foreground">No quests</span>
        )}
      </p>
    );
  };
  return (
    <div ref={box} className="mx-auto grid w-full max-w-sm grid-cols-[1fr_auto_1fr] items-center gap-x-3 gap-y-1.5 text-center">
      <div className="col-start-2">{label(0)}</div>
      <div className="col-start-1 row-start-2">{label(3)}</div>
      <svg viewBox="-80 -80 160 160" className="col-start-2 row-start-2 size-40" aria-hidden>
        <g fill="none" stroke="var(--border)">
          <circle r={R} />
          <circle r={R / 2} strokeDasharray="2 4" />
          <path d={`M0 ${-R}V${R}M${-R} 0H${R}`} />
        </g>
        <motion.g initial={{ scale: reduce ? 1 : 0.1, opacity: reduce ? 1 : 0 }} animate={seen ? { scale: 1, opacity: 1 } : undefined} transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}>
          <path d={`${star}Z`} fill="var(--primary)" fillOpacity="0.28" stroke="var(--primary)" strokeWidth="1.5" strokeLinejoin="round" />
          {arms.map(({ area, x, y, reach, found }) => found && <circle key={area} cx={x * reach} cy={y * reach} r="4" fill="var(--primary)" stroke="var(--background)" strokeWidth="2" />)}
        </motion.g>
      </svg>
      <div className="col-start-3 row-start-2">{label(1)}</div>
      <div className="col-start-2 row-start-3">{label(2)}</div>
    </div>
  );
}
