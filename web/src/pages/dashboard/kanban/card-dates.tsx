import { useId } from "react";
import { CalendarDays, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { CardDates } from "@/lib/card-dates";
import { addDays } from "@/lib/kanban-schedule";
import { cn } from "@/lib/utils";

// A new time starts at 09:00, as a reminder's does.
const defaultTime = "09:00";

// CardDatesField edits a card's dates: Add a date fills in today, then a
// day (and a time, with Time on), or a start and a due with Date range on.
// The days keep in order as they change: a start moved past the due moves
// the due with it, and a due moved before the start moves the start.
export function CardDatesField({
  value,
  onChange,
  today,
  className,
}: {
  value: CardDates | null;
  onChange: (d: CardDates | null) => void;
  today: string;
  className?: string;
}) {
  const id = useId();
  if (!value) {
    return (
      <Button
        type="button"
        variant="outline"
        className={cn("h-11 gap-1.5 rounded-full px-3 text-xs font-normal text-muted-foreground hover:text-foreground md:h-8", className)}
        onClick={() => onChange({ due: today, time: "", start: null })}
      >
        <CalendarDays className="h-3.5 w-3.5" aria-hidden />
        Add a date
      </Button>
    );
  }
  const range = value.start !== null;
  const input =
    "h-11 min-w-0 rounded-md border border-border bg-transparent px-2.5 font-mono text-sm tabular-nums outline-none [color-scheme:inherit] focus-visible:ring-2 focus-visible:ring-ring md:h-9 md:text-xs";
  const label = "w-12 shrink-0 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground";
  return (
    <div className={cn("grid gap-2", className)}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Switch
          on={range}
          label="Date range"
          onChange={(on) =>
            onChange(
              on
                ? // The day picked becomes the start, the due the day after.
                  { ...value, start: value.due, due: addDays(value.due, 1) }
                : { ...value, start: null },
            )
          }
        />
        <Switch on={value.time !== ""} label="Time" onChange={(on) => onChange({ ...value, time: on ? defaultTime : "" })} />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="ml-auto h-11 w-11 text-muted-foreground hover:text-foreground md:h-8 md:w-8"
          aria-label="Remove the date"
          onClick={() => onChange(null)}
        >
          <X className="h-4 w-4" aria-hidden />
        </Button>
      </div>
      {range && (
        <div className="flex min-w-0 items-center gap-2">
          <label htmlFor={`${id}-start`} className={label}>
            Starts
          </label>
          <input
            id={`${id}-start`}
            type="date"
            required
            value={value.start ?? ""}
            onChange={(e) => {
              const start = e.target.value;
              if (!start) return;
              onChange({ ...value, start, due: start > value.due ? start : value.due });
            }}
            className={cn(input, "flex-1")}
          />
        </div>
      )}
      <div className="flex min-w-0 items-center gap-2">
        <label htmlFor={`${id}-due`} className={label}>
          Due
        </label>
        <input
          id={`${id}-due`}
          type="date"
          required
          value={value.due}
          onChange={(e) => {
            const due = e.target.value;
            if (!due) return;
            onChange({ ...value, due, start: value.start !== null && value.start > due ? due : value.start });
          }}
          className={cn(input, "flex-1")}
        />
      </div>
      {value.time !== "" && (
        <div className="flex min-w-0 items-center gap-2">
          <label htmlFor={`${id}-time`} className={label}>
            At<span className="sr-only"> (due time, in your timezone)</span>
          </label>
          <input
            id={`${id}-time`}
            type="time"
            required
            value={value.time}
            onChange={(e) => e.target.value && onChange({ ...value, time: e.target.value })}
            className={cn(input, "flex-1")}
          />
        </div>
      )}
    </div>
  );
}

// Switch is a small labelled on/off switch.
function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs text-muted-foreground md:min-h-8">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={() => onChange(!on)}
        className={cn(
          "relative h-4 w-7 shrink-0 rounded-full border border-border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          on ? "bg-primary" : "bg-muted",
        )}
      >
        <span
          className={cn(
            "absolute left-px top-1/2 h-3 w-3 -translate-y-1/2 rounded-full transition-transform",
            on ? "translate-x-3 bg-primary-foreground" : "translate-x-0 bg-muted-foreground",
          )}
        />
      </button>
      <span className={on ? "text-foreground" : undefined}>{label}</span>
    </label>
  );
}
