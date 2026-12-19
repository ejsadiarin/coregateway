import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { AnimatePresence, motion, useAnimationControls, useReducedMotion } from "motion/react";
import { BellRing, CalendarClock, CalendarDays, Check, Clock, Minus, Plus } from "lucide-react";
import type { KanbanReminder, KanbanScheduleInput, KanbanWeekday } from "@/types/kanban";
import { useUserTimezone } from "@/hooks/use-user-timezone";
import { BottomSheet, Field, Pill, Segmented } from "@/components/budget/ledger/bottom-sheet";
import { useSheetClose } from "@/components/budget/ledger/use-sheet-close";
import { clockLabel } from "@/lib/format";
import { cn } from "@/lib/utils";
import { inWeekOrder, useWeekStart } from "@/lib/week-start";
import {
  fieldsOf,
  oncePresets,
  relativeDay,
  reminderEdit,
  reminderPreview,
  scheduleOf,
  todayIn,
  wallNowIn,
  weekdayNames,
  zoneLabel,
  type ScheduleField,
  type ScheduleFields,
} from "@/lib/kanban-schedule";
import { KanbanRequestError, type FeedNote } from "@/lib/kanban";
import { useRemindersQueue } from "./use-reminders-queue";

// What the reminder dialog is doing: adding a reminder (from the Reminders
// page, maybe at a chosen moment, or from the Feed, pre-filled with text and
// linked to note), or editing one.
export type ReminderDialogState =
  { mode: "new"; at?: string; text?: string; note?: FeedNote } | { mode: "edit"; reminder: KanbanReminder };

// ReminderDialog adds or edits a reminder in a sheet: across the bottom of
// a phone, swiped down to close, and a card in the middle of a wider
// screen, as the Budget's are (coregateway#161).
export function ReminderDialog({
  state,
  onClose,
  onSaved,
}: {
  state: ReminderDialogState | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  // Mounted only while open, so each opening plays the sheet in afresh.
  return state && <ReminderSheet state={state} onClose={onClose} onSaved={onSaved} />;
}

const SUNDAY_FIRST: KanbanWeekday[] = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const KINDS = ["once", "daily", "weekly", "every"] as const;
const KIND_LABELS = { once: "Once", daily: "Daily", weekly: "Weekly", every: "Every…" };
// The times a repeating reminder offers at a tap; any other is a pick away.
const TIMES = ["07:00", "09:00", "12:00", "20:00"];
const WEEKDAYS: KanbanWeekday[] = ["MO", "TU", "WE", "TH", "FR"];
const WEEKENDS: KanbanWeekday[] = ["SA", "SU"];

// fieldOf names the form field a coreban 400 detail is about, if any.
function fieldOf(detail: string): "message" | ScheduleField | null {
  if (detail.startsWith("message")) return "message";
  const field = /^schedule\.(at|time|weekdays|days|from)\b/.exec(detail)?.[1];
  return (field as ScheduleField | undefined) ?? null;
}

// The reminder sheet, in the Budget sheet's manner: Cancel and a ringing
// bell across the top, the message large, a live card that reads the
// reminder back as it will ring, and taps rather than fields for when.
function ReminderSheet({
  state,
  onClose,
  onSaved,
}: {
  state: ReminderDialogState;
  onClose: () => void;
  onSaved: () => void;
}) {
  const timezone = useUserTimezone().data?.timezone;
  const zone = timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const queue = useRemindersQueue();
  const sheet = useSheetClose(onClose);
  const weekStart = useWeekStart();
  const order = useMemo(() => inWeekOrder(SUNDAY_FIRST, weekStart), [weekStart]);
  const reduceMotion = useReducedMotion();
  const editing = state.mode === "edit" ? state.reminder : undefined;
  const title = editing ? "Edit reminder" : "New reminder";

  const [message, setMessage] = useState(editing?.message ?? (state.mode === "new" ? (state.text ?? "") : ""));
  const [fields, setFields] = useState<ScheduleFields>(() => {
    const f = fieldsOf(editing?.schedule);
    return state.mode === "new" && state.at ? { ...f, at: state.at } : f;
  });
  const set = (patch: Partial<ScheduleFields>) => setFields((f) => ({ ...f, ...patch }));
  const [missing, setMissing] = useState<{ field: ScheduleField; error: string } | null>(null);
  const [done, setDone] = useState(false);

  // Now, on the owner's clock; a minute's tick keeps "in 5 min" honest.
  const [now, setNow] = useState(() => wallNowIn(new Date(), zone));
  useEffect(() => {
    setNow(wallNowIn(new Date(), zone));
    const t = window.setInterval(() => setNow(wallNowIn(new Date(), zone)), 30_000);
    return () => window.clearInterval(t);
  }, [zone]);
  const today = todayIn(new Date(), zone);

  const preview = reminderPreview(fields, now, order, clockLabel);
  const presets = oncePresets(now);

  // The bell rings as the sheet opens and again when the reminder is set.
  const bell = useAnimationControls();
  useEffect(() => {
    if (reduceMotion) return;
    void bell.start({ rotate: [0, -18, 15, -10, 6, -2, 0], transition: { duration: 0.8, delay: 0.25, ease: "easeInOut" } });
  }, [bell, reduceMotion, done]);

  const mutation = useMutation({
    mutationFn: ({ message, schedule }: { message: string; schedule: KanbanScheduleInput }) =>
      state.mode === "edit"
        ? queue.edit(state.reminder, reminderEdit(state.reminder.schedule, message, schedule))
        : queue.create({ message, schedule, note: state.note }),
    onSuccess: () => {
      onSaved();
      // The button turns into a check for a moment, then the sheet goes.
      setDone(true);
      window.setTimeout(sheet.close, 520);
    },
  });

  const detail = mutation.error instanceof KanbanRequestError ? mutation.error.detail : "";
  const badField = fieldOf(detail);
  const plain = detail.replace(/^schedule\.(\w+)/, "This").replace(/^message/, "The message");
  const errorText =
    missing?.error ?? (badField ? plain : mutation.error ? detail || (editing ? "Couldn't save this reminder." : "Couldn't add this reminder.") : "");
  const busy = mutation.isPending;

  const submit = () => {
    if (busy || done) return;
    const read = scheduleOf(fields);
    if (!("schedule" in read)) {
      setMissing(read);
      return;
    }
    setMissing(null);
    mutation.mutate({ message, schedule: read.schedule });
  };

  // The button repeats the moment once the form names a whole one.
  const summary = "schedule" in scheduleOf(fields) ? [preview.when, preview.time].filter(Boolean).join(" · ") : "";
  const saveLabel = editing ? "Save changes" : "Save reminder";

  return (
    <BottomSheet
      open={sheet.open}
      onOpenChange={(o) => !o && onClose()}
      title={title}
      description={
        editing
          ? "Changes show on the Reminders page too."
          : state.mode === "new" && state.note
            ? "Saved to your reminders, with a note in the Feed that shows it."
            : "Pushed to your phone through ntfy at the moment you choose."
      }
      header={
        <div className="flex items-center justify-between">
          {/* On a wider screen the sheet's own Close (×) stands in; this keeps
              its room so the title stays centred. */}
          <button type="button" onClick={sheet.close} className="h-9 w-16 text-left text-[15px] font-medium text-muted-foreground hover:text-foreground sm:invisible">
            Cancel
          </button>
          <p className="flex items-center gap-2 text-[15px] font-semibold">
            <motion.span animate={bell} style={{ originY: 0.1 }} className="inline-flex text-[var(--chart-4)]">
              <BellRing className="h-[18px] w-[18px]" aria-hidden />
            </motion.span>
            {title}
          </p>
          <span className="w-16" />
        </div>
      }
      footer={
        <div className="flex flex-col gap-2">
          <AnimatePresence initial={false}>
            {errorText && (
              <motion.p
                role="alert"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="text-sm text-destructive"
              >
                {errorText}
              </motion.p>
            )}
          </AnimatePresence>
          <button
            type="button"
            onClick={submit}
            disabled={busy || done}
            className={cn(
              "flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 text-base font-semibold text-primary-foreground transition-[opacity,transform] duration-300 active:scale-[0.98] disabled:opacity-40",
              done && "disabled:opacity-100",
            )}
          >
            <AnimatePresence mode="wait" initial={false}>
              {done ? (
                <motion.span
                  key="done"
                  initial={reduceMotion ? false : { scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: "spring", bounce: 0.5, duration: 0.4 }}
                  className="flex items-center gap-2"
                >
                  <Check className="h-5 w-5" strokeWidth={3} aria-hidden />
                  <span className="sr-only">Saved</span>
                </motion.span>
              ) : (
                <motion.span key="label" exit={{ opacity: 0, scale: 0.9 }} transition={{ duration: 0.12 }} className="truncate">
                  {busy ? "Saving…" : saveLabel}
                  {!busy && summary && !preview.past && <span className="font-medium opacity-75"> · {summary}</span>}
                </motion.span>
              )}
            </AnimatePresence>
          </button>
        </div>
      }
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {/* The message, large: it is what reaches the phone. */}
        <div className="rounded-2xl border border-foreground/12 bg-background px-3.5 py-3 transition-colors focus-within:border-primary/60">
          <label htmlFor="reminder-message" className="sr-only">
            Message
          </label>
          <textarea
            id="reminder-message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Remind me to…"
            rows={1}
            // Typing a fresh one opens the keyboard; a prefilled one leaves
            // the quick picks in view.
            autoFocus={!message}
            aria-invalid={badField === "message" ? true : undefined}
            className="block max-h-40 min-h-8 w-full resize-none bg-transparent text-xl leading-snug font-medium text-foreground outline-none [field-sizing:content] placeholder:text-foreground/30"
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
            }}
          />
        </div>

        <PreviewCard preview={preview} zone={timezone ? zoneLabel(timezone) : ""} repeating={fields.kind !== "once"} />

        <Field label="Repeat">
          <Segmented label="Repeat" options={KINDS} value={fields.kind} labels={KIND_LABELS} onChange={(kind) => set({ kind })} />
        </Field>

        {/* What "when" means changes with the repeat; each slides in. */}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={fields.kind}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="flex flex-col gap-5"
          >
            {fields.kind === "once" && (
              <Field label="When">
                <div className="flex flex-wrap gap-2">
                  {presets.map((p) => (
                    <Pill key={p.label} on={fields.at === p.at} onClick={() => set({ at: p.at })}>
                      {p.label}
                    </Pill>
                  ))}
                  <MomentPill
                    value={fields.at}
                    on={!!fields.at && !presets.some((p) => p.at === fields.at)}
                    label={fields.at ? `${relativeDay(fields.at.slice(0, 10), today)}, ${clockLabel(fields.at.slice(11, 16))}` : ""}
                    onChange={(at) => set({ at })}
                  />
                </div>
              </Field>
            )}

            {fields.kind === "weekly" && (
              <Field
                label="Days"
                aside={
                  <div className="flex gap-3 text-[13px]">
                    <QuickLink onClick={() => set({ weekdays: WEEKDAYS })}>Weekdays</QuickLink>
                    <QuickLink onClick={() => set({ weekdays: WEEKENDS })}>Weekends</QuickLink>
                  </div>
                }
              >
                <div role="group" aria-label="Days" className="flex justify-between gap-1.5">
                  {order.map((d) => {
                    const on = fields.weekdays.includes(d);
                    return (
                      <motion.button
                        key={d}
                        type="button"
                        aria-pressed={on}
                        aria-label={weekdayNames[d]}
                        whileTap={{ scale: 0.88 }}
                        animate={on && !reduceMotion ? { scale: [1, 1.14, 1] } : { scale: 1 }}
                        transition={{ duration: 0.25 }}
                        onClick={() => set({ weekdays: on ? fields.weekdays.filter((x) => x !== d) : [...fields.weekdays, d] })}
                        className={cn(
                          "grid aspect-square w-full max-w-11 place-items-center rounded-full font-mono text-xs transition-colors",
                          on ? "bg-foreground font-semibold text-background" : "border border-foreground/15 text-foreground hover:bg-foreground/5",
                        )}
                      >
                        {weekdayNames[d].slice(0, 2)}
                      </motion.button>
                    );
                  })}
                </div>
              </Field>
            )}

            {fields.kind === "every" && (
              <div className="flex flex-wrap items-end gap-x-6 gap-y-5">
                <Field label="Every" htmlFor="reminder-days">
                  <DaysStepper value={fields.days} onChange={(days) => set({ days })} />
                </Field>
                <Field label="Starting">
                  <div className="flex flex-wrap gap-2">
                    <Pill on={!fields.from || fields.from === today} onClick={() => set({ from: "" })}>
                      Today
                    </Pill>
                    <DatePill value={fields.from} on={!!fields.from && fields.from !== today} min={today} onChange={(from) => set({ from })} />
                  </div>
                </Field>
              </div>
            )}

            {fields.kind !== "once" && (
              <Field label="At">
                <div className="flex flex-wrap gap-2">
                  {TIMES.map((t) => (
                    <Pill key={t} on={fields.time === t} onClick={() => set({ time: t })} className="tabular-nums">
                      {clockLabel(t)}
                    </Pill>
                  ))}
                  <TimePill value={fields.time} on={!!fields.time && !TIMES.includes(fields.time)} onChange={(time) => set({ time })} />
                </div>
              </Field>
            )}
          </motion.div>
        </AnimatePresence>
      </form>
    </BottomSheet>
  );
}

// PreviewCard reads the reminder back as it will ring; each part rolls
// over to its new value as the form changes.
function PreviewCard({ preview, zone, repeating }: { preview: ReturnType<typeof reminderPreview>; zone: string; repeating: boolean }) {
  return (
    <div
      aria-live="polite"
      className="relative flex items-center gap-3.5 overflow-hidden rounded-2xl border border-[color-mix(in_oklab,var(--chart-4)_30%,transparent)] bg-[color-mix(in_oklab,var(--chart-4)_8%,transparent)] px-4 py-3.5"
    >
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[color-mix(in_oklab,var(--chart-4)_18%,transparent)] text-[var(--chart-4)]">
        <CalendarClock className="h-5 w-5" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">{repeating ? "Rings" : "Rings once"}</p>
        <div className="flex items-baseline gap-2 overflow-hidden">
          <Roll value={preview.when} className={cn("truncate text-lg font-semibold", !preview.time && !preview.note && "text-muted-foreground")} />
          {preview.time && <Roll value={preview.time} className="shrink-0 font-mono text-base tabular-nums text-foreground/85" />}
        </div>
        <Roll
          value={[preview.note, zone].filter(Boolean).join(" · ")}
          className={cn("truncate text-xs", preview.past ? "text-destructive" : "text-muted-foreground")}
        />
      </div>
    </div>
  );
}

// Roll shows text that slides up and out as a new value slides in.
function Roll({ value, className }: { value: string; className?: string }) {
  return (
    <span className={cn("relative block", className)}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={value}
          initial={{ y: "70%", opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: "-70%", opacity: 0 }}
          transition={{ duration: 0.22, ease: "easeOut" }}
          className="block truncate"
        >
          {value || " "}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

function QuickLink({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="font-medium text-primary hover:underline">
      {children}
    </button>
  );
}

// DaysStepper is the "every N days" count: − and + around the number,
// which rolls as it changes; the number can be typed too.
function DaysStepper({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const n = Number(value) || 0;
  const step = (d: number) => onChange(String(Math.min(365, Math.max(1, n + d))));
  return (
    <div className="flex h-[42px] items-center rounded-full border border-foreground/15">
      <button type="button" aria-label="Fewer days" onClick={() => step(-1)} disabled={n <= 1} className="grid h-full w-10 place-items-center rounded-l-full hover:bg-foreground/5 disabled:opacity-30">
        <Minus className="h-4 w-4" aria-hidden />
      </button>
      <input
        id="reminder-days"
        type="number"
        inputMode="numeric"
        min={1}
        max={365}
        aria-label="Every how many days"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-12 bg-transparent text-center font-mono text-lg font-semibold tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
      />
      <span className="pr-1 text-sm text-muted-foreground">days</span>
      <button type="button" aria-label="More days" onClick={() => step(1)} disabled={n >= 365} className="grid h-full w-10 place-items-center rounded-r-full hover:bg-foreground/5 disabled:opacity-30">
        <Plus className="h-4 w-4" aria-hidden />
      </button>
    </div>
  );
}

// A pill over a hidden native picker: the device's own date and time
// wheels, opened from the pill.
function PickerPill({
  type,
  value,
  on,
  label,
  ariaLabel,
  icon,
  min,
  onChange,
}: {
  type: "date" | "time" | "datetime-local";
  value: string;
  on: boolean;
  label: string;
  ariaLabel: string;
  icon: ReactNode;
  min?: string;
  onChange: (v: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const id = useId();
  return (
    <span
      className={cn(
        "relative inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm transition-colors",
        on ? "bg-foreground font-semibold text-background" : "border border-dashed border-foreground/25 font-medium",
      )}
    >
      {icon}
      <span className="tabular-nums">{label}</span>
      <input
        ref={ref}
        id={id}
        type={type}
        aria-label={ariaLabel}
        value={value}
        min={min}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        onClick={() => {
          // A desktop browser opens the picker only from its own icon,
          // which the hidden input leaves out of reach, so open it here.
          try {
            ref.current?.showPicker?.();
          } catch {
            /* the browser opens it itself */
          }
        }}
        className="absolute inset-0 cursor-pointer opacity-0"
      />
    </span>
  );
}

function MomentPill({ value, on, label, onChange }: { value: string; on: boolean; label: string; onChange: (v: string) => void }) {
  return (
    <PickerPill
      type="datetime-local"
      value={value}
      on={on}
      label={on ? label : "Pick a date & time"}
      ariaLabel="When"
      icon={<CalendarDays className="h-3.5 w-3.5" aria-hidden />}
      onChange={onChange}
    />
  );
}

function TimePill({ value, on, onChange }: { value: string; on: boolean; onChange: (v: string) => void }) {
  return (
    <PickerPill
      type="time"
      value={value}
      on={on}
      label={on ? clockLabel(value) : "Other time"}
      ariaLabel="Time of day"
      icon={<Clock className="h-3.5 w-3.5" aria-hidden />}
      onChange={onChange}
    />
  );
}

function DatePill({ value, on, min, onChange }: { value: string; on: boolean; min: string; onChange: (v: string) => void }) {
  return (
    <PickerPill
      type="date"
      value={value}
      on={on}
      min={min}
      label={on ? relativeDay(value, min) : "Pick a day"}
      ariaLabel="Counting from"
      icon={<CalendarDays className="h-3.5 w-3.5" aria-hidden />}
      onChange={onChange}
    />
  );
}
