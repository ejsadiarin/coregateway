import { percent, weekdaysOf } from "@/lib/quest-history";
import { cn } from "@/lib/utils";
import type { QuestSummary } from "@/types/quest";

const NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

// Weekdays is how much gets cleared on each day of the week, the best one in
// the signal colour.
export function Weekdays({ days }: { days: QuestSummary["days"] }) {
  const week = weekdaysOf(days);
  const best = Math.max(...week.map(percent));
  return (
    <ul className="grid flex-1 grid-cols-7 gap-2">
      {week.map((d, i) => {
        const share = percent(d);
        const top = share > 0 && share === best;
        return (
          <li key={i} className="flex flex-col items-center gap-1.5" title={`${NAMES[i]}: ${d.cleared} of ${d.scheduled} cleared`}>
            <span className={cn("text-xs tabular-nums", top ? "font-semibold" : "text-muted-foreground")}>{d.scheduled ? `${share}%` : "–"}</span>
            <span className="relative min-h-28 w-full max-w-9 flex-1 overflow-hidden rounded-md bg-foreground/[0.06]" aria-hidden>
              <span className={cn("absolute inset-x-0 bottom-0 rounded-t-sm", top ? "bg-primary" : "bg-muted-foreground/45")} style={{ height: `${share}%` }} />
            </span>
            <span className={cn("text-xs", top ? "font-semibold" : "text-muted-foreground")}>
              <span aria-hidden>{NAMES[i].slice(0, 3)}</span>
              <span className="sr-only">{NAMES[i]}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
