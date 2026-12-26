import { Flame } from "lucide-react";
import { AreaIcon } from "@/components/quests/area-icon";
import { weekdayOf } from "@/lib/daily";
import { historyOf } from "@/lib/quest-history";
import { streakText } from "@/lib/quests";
import { cn } from "@/lib/utils";
import type { Quest, QuestSummary } from "@/types/quest";

// History is each quest's days as a row of cells, filled as far as it got,
// with its streak. The day picked in the sky is outlined here too, and a tap
// on a day picks it.
export function History({
  quests,
  streaks,
  dates,
  picked,
  onPick,
}: {
  quests: Quest[];
  streaks: QuestSummary["streaks"];
  dates: string[];
  picked: string;
  onPick: (date: string) => void;
}) {
  const columns = { gridTemplateColumns: `repeat(${dates.length}, minmax(0, 1fr))` };
  const row = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 md:grid-cols-[13rem_minmax(0,1fr)_5rem]";
  return (
    <div>
      <ul className="space-y-4 md:space-y-2.5">
        {quests.map((q) => {
          const cells = historyOf(q, dates);
          const due = cells.filter((c) => c !== null);
          const streak = streaks.find((s) => s.id === q.id)?.days ?? 0;
          return (
            <li key={q.id} className={cn(row, "gap-y-2")}>
              <p className="flex min-w-0 items-center gap-2.5">
                <AreaIcon area={q.area} className="size-8 rounded-lg" />
                <span className="truncate font-medium">{q.title}</span>
                <span className="sr-only">
                  {due.filter((c) => c === 1).length} of {due.length} days cleared
                </span>
              </p>
              <div className="col-span-2 row-start-2 grid gap-[3px] md:col-span-1 md:col-start-2 md:row-start-1" style={columns} aria-hidden>
                {cells.map((share, i) => (
                  <span
                    key={dates[i]}
                    onClick={() => onPick(dates[i])}
                    className={cn("relative grid h-7 cursor-pointer place-items-center rounded-[5px] md:h-8", quests.length <= 6 && "lg:h-11", dates[i] === picked && "ring-[1.5px] ring-foreground/70")}
                  >
                    {share === null ? (
                      <span className="size-[3px] rounded-full bg-muted-foreground/40" />
                    ) : (
                      <span className="absolute inset-0 overflow-hidden rounded-[inherit] bg-foreground/[0.09]">
                        <span className="absolute inset-x-0 bottom-0 bg-[var(--chart-2)] opacity-80" style={{ height: `${share * 100}%` }} />
                      </span>
                    )}
                  </span>
                ))}
              </div>
              <p className={cn("col-start-2 row-start-1 flex items-center justify-end gap-1.5 text-sm tabular-nums md:col-start-3", streak === 0 && "text-muted-foreground")}>
                {streak > 0 ? (
                  <>
                    <Flame className="size-3.5 text-primary" aria-hidden />
                    <span className="sr-only">Streak: </span>
                    {streakText(streak)}
                  </>
                ) : (
                  <span aria-label="No streak">–</span>
                )}
              </p>
            </li>
          );
        })}
      </ul>
      {/* The date under each Monday, and today. */}
      <div className={cn(row, "mt-1.5")} aria-hidden>
        <div className="col-span-2 grid gap-[3px] text-[11px] tabular-nums text-muted-foreground md:col-span-1 md:col-start-2" style={columns}>
          {dates.map((d, i) => {
            const last = i === dates.length - 1;
            const monday = weekdayOf(d) === 1 && i < dates.length - 3;
            return (
              <span key={d} className={cn("flex whitespace-nowrap", last ? "justify-end text-foreground" : "justify-center")}>
                {last ? "Today" : monday ? Number(d.slice(8)) : ""}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
}
