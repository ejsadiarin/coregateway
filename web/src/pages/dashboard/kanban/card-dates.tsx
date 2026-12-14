import { useId, useRef, useState, type ReactNode } from "react";
import { CalendarDays, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { summary, type CardDates } from "@/lib/card-dates";
import { addDays } from "@/lib/kanban-schedule";
import { cn } from "@/lib/utils";

// A new time starts at 09:00, as a reminder's does.
const defaultTime = "09:00";

// CardDatesField edits a card's dates: Add a date fills in today, then a
// Due day (and a time, with Time on), or a Start and an End with Date range
// on (the end is the card's due). The days keep in order as they change: a
// start moved past the end moves the end with it, and the reverse.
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
    "h-11 min-w-0 flex-1 rounded-md border border-border bg-transparent px-2.5 font-mono text-sm tabular-nums outline-none [color-scheme:inherit] focus-visible:ring-2 focus-visible:ring-ring md:h-9 md:text-xs";
  const label = "w-12 shrink-0 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground";
  const setDue = (due: string) =>
    due && onChange({ ...value, due, start: value.start !== null && value.start > due ? due : value.start });
  // One-tap days for a single due, from today.
  const picks = [
    { label: "Today", day: today },
    { label: "Tomorrow", day: addDays(today, 1) },
    { label: "In a week", day: addDays(today, 7) },
  ];
  return (
    <div className={cn("grid gap-2", className)}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Switch
          on={range}
          label="Date range"
          onChange={(on) =>
            onChange(
              on
                ? // The day picked becomes the start, and it ends the day after.
                  { ...value, start: value.due, due: addDays(value.due, 1) }
                : // Back to one day: the end stays as the due.
                  { ...value, start: null },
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

      {range ? (
        <>
          <Row id={`${id}-start`} label="Start" labelClass={label}>
            <input
              id={`${id}-start`}
              type="date"
              required
              value={value.start ?? ""}
              onChange={(e) => {
                const start = e.target.value;
                if (start) onChange({ ...value, start, due: start > value.due ? start : value.due });
              }}
              className={input}
            />
          </Row>
          <Row id={`${id}-end`} label="End" labelClass={label}>
            <input
              id={`${id}-end`}
              type="date"
              required
              min={value.start ?? undefined}
              value={value.due}
              onChange={(e) => setDue(e.target.value)}
              className={input}
            />
          </Row>
        </>
      ) : (
        <>
          <Row id={`${id}-due`} label="Due" labelClass={label}>
            <input
              id={`${id}-due`}
              type="date"
              required
              value={value.due}
              onChange={(e) => setDue(e.target.value)}
              className={input}
            />
          </Row>
          <div className="flex flex-wrap gap-1.5 pl-14" role="group" aria-label="Quick days">
            {picks.map((p) => (
              <button
                key={p.label}
                type="button"
                aria-pressed={value.due === p.day}
                onClick={() => setDue(p.day)}
                className={cn(
                  "min-h-9 rounded-full border border-border px-3 text-xs text-muted-foreground transition-colors hover:text-foreground md:min-h-7",
                  value.due === p.day && "border-primary/60 bg-primary/10 text-foreground",
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        </>
      )}

      {value.time !== "" && (
        <Row id={`${id}-time`} label="At" srLabel={range ? " (end time, in your timezone)" : " (due time, in your timezone)"} labelClass={label}>
          <input
            id={`${id}-time`}
            type="time"
            required
            value={value.time}
            onChange={(e) => e.target.value && onChange({ ...value, time: e.target.value })}
            className={input}
          />
        </Row>
      )}

      <p className="pl-14 text-xs text-muted-foreground" aria-live="polite">
        {summary(value, today)}
      </p>
    </div>
  );
}

// Row is one labelled field of the panel.
function Row({
  id,
  label,
  srLabel,
  labelClass,
  children,
}: {
  id: string;
  label: string;
  srLabel?: string;
  labelClass: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <label htmlFor={id} className={labelClass}>
        {label}
        {srLabel && <span className="sr-only">{srLabel}</span>}
      </label>
      {children}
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

// CardDatesButton is the card's dates as one quiet chip ("Due tomorrow, Thu
// 10 Dec", "Wed 9 Dec – Fri 11 Dec · 3 days"), opening the full field in a
// popover inside the card's sheet. With no date, Add a date gives it today
// and opens the field, as the inline field did. onDone runs as the popover
// closes: the card saves its dates then, not on every tweak.
export function CardDatesButton({
  value,
  onChange,
  today,
  onDone,
}: {
  value: CardDates | null;
  onChange: (d: CardDates | null) => void;
  today: string;
  onDone: (d: CardDates | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const latest = useRef(value);
  latest.current = value;
  const set = (d: CardDates | null) => {
    latest.current = d;
    onChange(d);
  };
  return (
    <Popover
      open={open && value !== null}
      onOpenChange={(o) => {
        if (o && !latest.current) set({ due: today, time: "", start: null });
        setOpen(o);
        if (!o) onDone(latest.current);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={value ? `Date: ${summary(value, today)}` : "Add a date"}
          className={cn(
            "flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left text-[13px] hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-8",
            !value && "text-muted-foreground",
          )}
        >
          <span className="min-w-0 truncate">{value ? summary(value, today) : "Add a date"}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent portal={false} className="w-[min(22rem,calc(100vw-1rem))]">
        {value && (
          <CardDatesField
            value={value}
            onChange={(d) => {
              set(d);
              // Removing the date closes the picker: there's nothing left in it.
              if (!d) {
                setOpen(false);
                onDone(null);
              }
            }}
            today={today}
          />
        )}
      </PopoverContent>
    </Popover>
  );
}
