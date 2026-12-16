import { motion, useReducedMotion } from "motion/react";
import { cn } from "@/lib/utils";

const R = 12;
const ROUND = 2 * Math.PI * R;

// QuestCheck is a quest's own button: a ring that fills as a counted quest
// goes up, then a filled disc with a check once it is cleared.
export function QuestCheck({ share, cleared, label, onClick }: { share: number; cleared: boolean; label: string; onClick: () => void }) {
  const reduce = useReducedMotion();
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={cleared}
      onClick={onClick}
      className="-ml-2 grid size-11 shrink-0 place-items-center rounded-full transition-transform active:scale-90"
    >
      <svg viewBox="0 0 28 28" className="size-7" aria-hidden>
        <circle cx="14" cy="14" r={R} className="fill-none stroke-muted-foreground/45" strokeWidth="1.5" />
        <motion.circle
          cx="14"
          cy="14"
          r={R}
          className="fill-none stroke-primary"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={ROUND}
          transform="rotate(-90 14 14)"
          initial={false}
          animate={{ strokeDashoffset: ROUND * (1 - share), opacity: share > 0 && !cleared ? 1 : 0 }}
          transition={{ duration: reduce ? 0 : 0.35, ease: "easeOut" }}
        />
        <motion.circle
          cx="14"
          cy="14"
          r="13"
          className="fill-[var(--chart-2)]"
          initial={false}
          animate={{ scale: cleared ? 1 : 0.4, opacity: cleared ? 1 : 0 }}
          transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 22 }}
        />
        <motion.path
          d="m8.6 14.4 3.7 3.7 7.1-7.9"
          className={cn("fill-none stroke-background")}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={false}
          animate={{ pathLength: cleared ? 1 : 0, opacity: cleared ? 1 : 0 }}
          transition={{ duration: reduce ? 0 : 0.28, delay: cleared && !reduce ? 0.08 : 0 }}
        />
      </svg>
    </button>
  );
}
