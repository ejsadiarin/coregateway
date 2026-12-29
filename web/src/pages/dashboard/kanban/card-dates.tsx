import { useId, useRef, useState, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";

import { summary, type CardDates } from "@/lib/card-dates";
import { clockLabel } from "@/lib/format";
import { addDays, formatDay, relativeDay } from "@/lib/kanban-schedule";
import { monthGrid, shiftMonth } from "@/lib/reminder-calendar";
import { cn } from "@/lib/utils";
import { inWeekOrder, useWeekStart } from "@/lib/week-start";
import { PropButton, PropPopover, type PropLayout } from "./card-props";

// A new time starts at 09:00, as a reminder's does.
const defaultTime = "09:00";

// shortDates is a card's dates as its button shows them: "Tomorrow",
// "Fri, 5:00 PM", "Today – Fri".
const shortDates = (d: CardDates, today: string) =>
  `${d.start && d.start < d.due ? `${relativeDay(d.start, today)} – ` : ""}${relativeDay(d.due, today)}${d.time ? `, ${clockLabel(d.time)}` : ""}`;

// DateProp is a card's dates as one property: its button, and a panel with
// quick days, a month to tap a day in, a time and a range. Picking a day
// that is all there is to pick closes it. onDone runs as the panel closes:
// the card saves its dates then, not on every tweak.
export function DateProp({
  value,
  onChange,
  onDone,
  today,
  layout,
}: {
  value: CardDates | null;
  onChange: (d: CardDates | null) => void;
  onDone?: (d: CardDates | null) => void;
  today: string;
  layout: PropLayout;
}) {
  const [open, setOpen] = useState(false);
  const latest = useRef(value);
  latest.current = value;
  const set = (d: CardDates | null) => {
    latest.current = d;
    onChange(d);
  };
  const change = (o: boolean) => {
    setOpen(o);
    if (!o) onDone?.(latest.current);
  };
  return (
    <PropPopover
      label="Date"
      open={open}
      onOpenChange={change}
      className="w-[min(18.5rem,calc(100vw-1rem))] p-2.5"
      trigger={
        <PropButton
          icon={<CalendarDays />}
          label={value ? `Date: ${summary(value, today)}` : "Date"}
          value={value ? shortDates(value, today) : undefined}
          layout={layout}
          hotkey="D"
          className={value && value.due < today ? "text-destructive" : undefined}
        />
      }
    >
      {(close) => <DatePanel value={value} onChange={set} today={today} close={close} />}
    </PropPopover>
  );
}

function DatePanel({
  value,
  onChange,
  today,
  close,
}: {
  value: CardDates | null;
  onChange: (d: CardDates | null) => void;
  today: string;
  close: () => void;
}) {
  const id = useId();
  const range = !!value && value.start !== null;
  const base: CardDates = value ?? { due: today, time: "", start: null };
  // Which end of a range a tap in the month sets next.
  const [end, setEnd] = useState<"start" | "due">("start");
  // The days keep in order as they change: a start moved past the end
  // moves the end with it, and the reverse.
  const setDue = (due: string) =>
    due && onChange({ ...base, due, start: base.start !== null && base.start > due ? due : base.start });
  const setStart = (start: string) => start && onChange({ ...base, start, due: start > base.due ? start : base.due });
  const pick = (day: string) => {
    if (range) {
      if (end === "start") setStart(day);
      else setDue(day);
      setEnd(end === "start" ? "due" : "start");
      return;
    }
    setDue(day);
    if (!base.time) close();
  };
  // Arrows go along the quick days, and down into the month.
  const month = useRef<HTMLDivElement>(null);
  const onQuickKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const at = e.currentTarget;
    const to =
      e.key === "ArrowRight"
        ? at.nextElementSibling
        : e.key === "ArrowLeft"
          ? at.previousElementSibling
          : e.key === "ArrowDown"
            ? (month.current?.querySelector("[aria-pressed=true]") ??
              month.current?.querySelector(`[data-day="${today}"]`) ??
              month.current?.querySelector("[data-day]"))
            : null;
    if (!to) return;
    e.preventDefault();
    (to as HTMLElement).focus();
  };
  const picks = [
    { label: "Today", day: today },
    { label: "Tomorrow", day: addDays(today, 1) },
    { label: "Next week", day: addDays(today, 7) },
  ];
  const input =
    "h-10 min-w-0 flex-1 rounded-md border border-border bg-transparent px-2 font-mono text-[13px] tabular-nums outline-none [color-scheme:inherit] focus-visible:ring-2 focus-visible:ring-ring md:h-8 md:text-xs";
  return (
    <div className="grid gap-2">
      <div className="flex items-end gap-1.5">
        {range ? (
          <>
            <Field id={`${id}-start`} label="Start">
              <input id={`${id}-start`} type="date" value={base.start ?? ""} onChange={(e) => setStart(e.target.value)} className={input} />
            </Field>
            <Field id={`${id}-end`} label="End">
              <input
                id={`${id}-end`}
                type="date"
                min={base.start ?? undefined}
                value={base.due}
                onChange={(e) => setDue(e.target.value)}
                className={input}
              />
            </Field>
          </>
        ) : (
          <input
            type="date"
            aria-label="Due"
            value={value?.due ?? ""}
            onChange={(e) => setDue(e.target.value)}
            className={cn(input, !value && "text-muted-foreground")}
          />
        )}
        {value && (
          <button
            type="button"
            aria-label="Remove the date"
            title="Remove the date"
            onClick={() => {
              onChange(null);
              close();
            }}
            className="grid h-10 w-9 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground md:h-8 md:w-8"
          >
            <X className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>

      {!range && (
        <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Quick days">
          {picks.map((p, i) => (
            <button
              key={p.label}
              type="button"
              data-first={i === 0 ? "" : undefined}
              onKeyDown={onQuickKey}
              aria-pressed={value?.due === p.day}
              onClick={() => pick(p.day)}
              className={cn(
                "min-h-10 rounded-md bg-muted/50 px-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground md:min-h-7",
                value?.due === p.day && "bg-primary/15 text-foreground",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
      )}

      <Month box={month} value={value} today={today} onPick={pick} />

      <div className="flex min-h-10 flex-wrap items-center gap-x-4 border-t border-border pt-1.5 md:min-h-8">
        <Switch on={base.time !== ""} label="Time" onChange={(on) => onChange({ ...base, time: on ? defaultTime : "" })} />
        {base.time !== "" && (
          <>
            <label htmlFor={`${id}-time`} className="sr-only">
              At ({range ? "end" : "due"} time, in your timezone)
            </label>
            <input
              id={`${id}-time`}
              type="time"
              value={base.time}
              onChange={(e) => e.target.value && onChange({ ...base, time: e.target.value })}
              className={cn(input, "max-w-28")}
            />
          </>
        )}
        <span className="ml-auto">
          <Switch
            on={range}
            label="Date range"
            onChange={(on) => {
              setEnd("due");
              onChange(
                on
                  ? // The day picked becomes the start, and it ends the day after.
                    { ...base, start: base.due, due: addDays(base.due, 1) }
                  : // Back to one day: the end stays as the due.
                    { ...base, start: null },
              );
            }}
          />
        </span>
      </div>
    </div>
  );
}

// Month is a small month to tap a day in, a range shown across its days.
// Arrows go from day to day, over into the next month or the one before.
function Month({
  box,
  value,
  today,
  onPick,
}: {
  box: RefObject<HTMLDivElement | null>;
  value: CardDates | null;
  today: string;
  onPick: (day: string) => void;
}) {
  const weekStart = useWeekStart();
  const [month, setMonth] = useState((value?.due ?? today).slice(0, 7));
  // It follows a date typed or picked elsewhere in the panel.
  const [seen, setSeen] = useState(value?.due);
  if (seen !== value?.due) {
    setSeen(value?.due);
    if (value) setMonth(value.due.slice(0, 7));
  }
  const from = value ? (value.start ?? value.due) : "";
  const arrows: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
  const onDayKey = (e: React.KeyboardEvent, day: string) => {
    const n = arrows[e.key];
    if (!n) return;
    e.preventDefault();
    const to = addDays(day, n);
    // Drawn at once, so the day is there to take the focus.
    if (!to.startsWith(month)) flushSync(() => setMonth(to.slice(0, 7)));
    box.current?.querySelector<HTMLElement>(`[data-day="${to}"]`)?.focus();
  };
  const step = (n: number, label: string, icon: ReactNode) => (
    <button
      type="button"
      aria-label={label}
      onClick={() => setMonth(shiftMonth(month, n))}
      className="grid h-9 w-9 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground md:h-7 md:w-7"
    >
      {icon}
    </button>
  );
  const name = new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <div ref={box} role="group" aria-label={`Pick a day, ${name}`}>
      <div className="flex items-center">
        <span className="flex-1 pl-1.5 text-xs font-medium" aria-live="polite">
          {name}
        </span>
        {step(-1, "Earlier month", <ChevronLeft className="h-4 w-4" aria-hidden />)}
        {step(1, "Later month", <ChevronRight className="h-4 w-4" aria-hidden />)}
      </div>
      <div className="grid grid-cols-7">
        {inWeekOrder(["S", "M", "T", "W", "T", "F", "S"], weekStart).map((d, i) => (
          <span key={i} aria-hidden className="py-1 text-center font-mono text-[10px] text-muted-foreground">
            {d}
          </span>
        ))}
        {monthGrid(month, weekStart).map((day) => {
          const on = !!value && (day === value.due || day === value.start);
          const within = !!value && day >= from && day <= value.due;
          return (
            <button
              key={day}
              type="button"
              data-day={day}
              onKeyDown={(e) => onDayKey(e, day)}
              aria-label={formatDay(day, Number(today.slice(0, 4)))}
              aria-pressed={on}
              onClick={() => onPick(day)}
              className={cn(
                "grid h-9 place-items-center rounded-md font-mono text-xs tabular-nums hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-7",
                !day.startsWith(month) && "text-muted-foreground/60",
                day === today && "font-semibold text-primary",
                within && "bg-primary/15",
                on && "bg-primary font-semibold text-primary-foreground hover:bg-primary",
              )}
            >
              {Number(day.slice(8))}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="grid min-w-0 flex-1 gap-0.5">
      <label htmlFor={id} className="pl-0.5 text-[11px] text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}

// Switch is a small labelled on/off switch.
export function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <label className="flex min-h-10 cursor-pointer items-center gap-2 text-xs text-muted-foreground md:min-h-8">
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
