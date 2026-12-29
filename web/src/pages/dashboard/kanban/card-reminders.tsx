import { useId, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, BellOff, BellPlus, Clock, Repeat, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useOutbox } from "@/contexts/outbox-context";
import { useUserTimezone } from "@/hooks/use-user-timezone";
import {
  defaultReminders,
  describeOffset,
  presetsFor,
  reminderAt,
  sameOffset,
  type DueOffset,
  type EditorDue,
} from "@/lib/due-reminders";
import { clockLabel } from "@/lib/format";
import { fetchKanbanReminders, kanbanErrorText } from "@/lib/kanban";
import { describeSchedule, oncePresets, relativeDay, reminderStatus, toInputValue, wallNowIn } from "@/lib/kanban-schedule";
import type { KanbanCard, KanbanReminder } from "@/types/kanban";
import { PickRow, PropButton, PropPopover, type PropLayout } from "./card-props";
import { withQueuedReminders } from "./reminders-outbox";
import { ReminderForm } from "./reminders";
import { useRemindersQueue } from "./use-reminders-queue";

// whenLabel is a moment (wall-clock) at a glance: "Today 5:00 PM".
export const whenLabel = (at: string, now: string) => `${relativeDay(at.slice(0, 10), now.slice(0, 10))} ${clockLabel(at.slice(11, 16))}`;

// ReminderPicker picks a reminder's moment: the usual times before the due,
// or with none (or none left) the usual times from now, and any date and
// time. What has
// passed or is taken isn't offered.
export function ReminderPicker({
  due,
  taken,
  now,
  onPick,
  onRepeat,
}: {
  due: EditorDue | null;
  // The moments already set.
  taken: string[];
  now: string;
  onPick: (o: DueOffset) => void;
  onRepeat?: () => void;
}) {
  const id = useId();
  const open = (at: string | null) => !!at && at > now && !taken.includes(at);
  const before = due
    ? presetsFor(due)
        .map((o) => ({ o, label: describeOffset(o), at: reminderAt(due, o) }))
        .filter((p) => open(p.at))
    : [];
  // Nothing left before the due, as when it has passed: from now, then.
  const fromNow = before.length === 0;
  const presets = fromNow
    ? oncePresets(now)
        .map((p) => ({ o: { at: p.at } as DueOffset, label: p.label, at: p.at }))
        .filter((p) => open(p.at))
    : before;
  const [at, setAt] = useState(() => {
    const day = due ? `${due.value.slice(0, 10)}T${due.kind === "at" ? due.value.slice(11, 16) : "09:00"}` : "";
    return open(day) ? day : oncePresets(now).find((p) => open(p.at))?.at ?? now;
  });
  const valid = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(at) && at > now;
  const add = () => valid && onPick({ at });
  return (
    <div>
      {presets.map((p) => (
        <PickRow key={p.label} icon={<Bell />} note={fromNow ? whenLabel(p.at!, now) : undefined} onClick={() => onPick(p.o)}>
          {p.label}
        </PickRow>
      ))}
      {/* A group, not a form: New card's form is around it. */}
      <div
        role="group"
        aria-label="Reminder at a date and time"
        className="mt-1 flex items-center gap-1.5 border-t border-border p-1 pt-2"
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
          e.preventDefault();
          e.stopPropagation();
          add();
        }}
      >
        <label htmlFor={`${id}-at`} className="sr-only">
          Remind at
        </label>
        <Input
          id={`${id}-at`}
          type="datetime-local"
          value={at}
          onChange={(e) => setAt(e.target.value)}
          aria-invalid={!valid || undefined}
          className="h-10 min-w-0 flex-1 px-2 font-mono text-[13px] tabular-nums md:h-8 md:text-xs"
        />
        <Button type="button" className="h-10 px-3 text-xs md:h-8" disabled={!valid} onClick={add}>
          Add
        </Button>
      </div>
      {onRepeat && (
        <PickRow icon={<Repeat />} onClick={onRepeat}>
          Repeat…
        </PickRow>
      )}
    </div>
  );
}

// CardReminders is a card's reminders as properties, and one tap to add one
// (coregateway#295): on a card with a due it is added there and then, at the
// due's time or on its day; with no due, or when that moment has passed or
// is set already, the picker opens. A reminder's own button changes or
// removes it.
export function CardReminders({ card, due, layout }: { card: KanbanCard; due: EditorDue | null; layout: PropLayout }) {
  const queryClient = useQueryClient();
  const outbox = useOutbox();
  const queue = useRemindersQueue();
  const { showToast } = useToast();
  const timezone = useUserTimezone().data?.timezone;
  const zone = timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [mode, setMode] = useState<"pick" | "repeat" | null>(null);
  const [error, setError] = useState("");
  const remindersQuery = useQuery({
    queryKey: ["kanban", "reminders", "card", card.id],
    queryFn: () => fetchKanbanReminders(card.id),
  });
  const reminders = withQueuedReminders(remindersQuery.data, outbox.items, card.id) ?? [];
  const now = wallNowIn(new Date(), zone);
  const onceAt = (r: KanbanReminder) => (r.schedule.kind === "once" ? toInputValue(r.schedule.at) : "");
  const taken = reminders.map(onceAt).filter(Boolean);
  // Every reminders list, the reminders page's included.
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["kanban", "reminders"] });

  const remove = useMutation({
    mutationFn: (r: KanbanReminder) => queue.remove(r),
    onMutate: () => setError(""),
    onSettled: refresh,
    onError: (err) => setError(kanbanErrorText(err, "Couldn't remove the reminder")),
  });
  const add = useMutation({
    mutationFn: (at: string) => queue.create({ message: "", schedule: { kind: "once", at }, card }),
    onMutate: () => {
      setError("");
      setMode(null);
    },
    onSuccess: (made, at) => {
      void refresh();
      const off = made.paused === "no_notification_target";
      showToast(`Reminder set for ${whenLabel(at, now)}${off ? ", but not sent until you set a notification target" : ""}`, off ? "warning" : "success", { label: "Undo", onClick: () => remove.mutate(made) });
    },
    onError: (err) => setError(kanbanErrorText(err, "Couldn't add the reminder")),
  });
  const move = useMutation({
    mutationFn: ({ r, at }: { r: KanbanReminder; at: string }) => queue.edit(r, { schedule: { kind: "once", at } }),
    onMutate: () => setError(""),
    onSettled: refresh,
    onError: (err) => setError(kanbanErrorText(err, "Couldn't change the reminder")),
  });

  // The one tap: at the due, or on its day; null when that can't be.
  const atDue = () => {
    if (!due || remindersQuery.isLoading) return null;
    const last = defaultReminders(due, now).at(-1);
    // A range's start alone is no reminder of its due.
    const at = last && !("start" in last) ? reminderAt(due, last) : null;
    return at && !taken.includes(at) ? at : null;
  };
  return (
    <section aria-label="Reminders" className="contents">
      <ul className="contents">
        {reminders.map((r) => (
          <li key={r.id} className={layout === "rows" ? "max-w-full md:w-full" : "max-w-full"}>
            <ReminderChip
              reminder={r}
              now={now}
              timezone={timezone}
              layout={layout}
              onMove={(at) => move.mutate({ r, at })}
              onRemove={() => remove.mutate(r)}
              onSaved={refresh}
              edit={(message, schedule) => queue.edit(r, { message, schedule })}
            />
          </li>
        ))}
      </ul>
      <PropPopover
        label="Add a reminder"
        open={mode !== null}
        onOpenChange={(o) => {
          if (!o) return setMode(null);
          const at = atDue();
          if (at) add.mutate(at);
          else setMode("pick");
        }}
        className={mode === "repeat" ? "max-h-[70dvh] w-80 overflow-y-auto p-3" : "w-72"}
        trigger={
          <PropButton
            icon={<BellPlus />}
            label={reminders.length > 0 ? "Add another reminder" : "Reminder"}
            layout={layout}
            hotkey="R"
            disabled={add.isPending}
          />
        }
      >
        {(close) =>
          mode === "repeat" ? (
            <ReminderForm
              timezone={timezone}
              submitLabel="Add"
              messageLabel="Message (the card's title if empty)"
              onCancel={close}
              onSaved={() => {
                close();
                void refresh();
              }}
              save={(message, schedule) => queue.create({ message, schedule, card })}
            />
          ) : (
            <ReminderPicker
              due={due}
              taken={taken}
              now={now}
              onPick={(o) => {
                const at = "at" in o ? o.at : due && reminderAt(due, o);
                if (at) add.mutate(at);
              }}
              onRepeat={() => setMode("repeat")}
            />
          )
        }
      </PropPopover>
      {error && (
        <p role="alert" className="w-full px-2 text-xs text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}

// ReminderChip is one reminder: when it rings, opening to change or remove
// it.
function ReminderChip({
  reminder: r,
  now,
  timezone,
  layout,
  onMove,
  onRemove,
  onSaved,
  edit,
}: {
  reminder: KanbanReminder;
  now: string;
  timezone: string | undefined;
  layout: PropLayout;
  onMove: (at: string) => void;
  onRemove: () => void;
  onSaved: () => void;
  edit: Parameters<typeof ReminderForm>[0]["save"];
}) {
  const once = r.schedule.kind === "once" ? toInputValue(r.schedule.at) : null;
  const [at, setAt] = useState(once ?? "");
  const state = reminderStatus(r, Number(now.slice(0, 4))).text;
  // One with words of its own says them too; the others say the card's title.
  const words = r.message && r.message !== r.card?.title ? ` · ${r.message}` : "";
  const label = `${once ? whenLabel(once, now) : describeSchedule(r.schedule)}${words}`;
  const past = !!once && !r.next_fire_at;
  // It won't ring: no target to send to, or its card is done.
  const off = !past && !!r.paused;
  const inputId = useId();
  return (
    <PropPopover
      label="Reminder"
      className={once ? "w-72 p-2" : "max-h-[70dvh] w-80 overflow-y-auto p-3"}
      onOpenChange={(o) => o && setAt(once ?? "")}
      trigger={
        <PropButton
          icon={off ? <BellOff className={r.paused === "no_notification_target" ? "text-[var(--chart-4)]" : undefined} /> : once ? <Bell /> : <Repeat />}
          label={`Reminder ${label}. ${state}`}
          value={label}
          layout={layout}
          className={past ? "text-muted-foreground line-through" : off ? "text-muted-foreground" : undefined}
        />
      }
    >
      {(close) => (
        <div className="grid gap-1.5">
          {once ? (
            <>
              <p className="flex items-center gap-1.5 px-1 text-[11px] text-muted-foreground">
                <Clock className="h-3 w-3" aria-hidden />
                {state}
              </p>
              <div className="flex items-center gap-1.5">
                <label htmlFor={inputId} className="sr-only">
                  Remind at
                </label>
                <Input
                  id={inputId}
                  type="datetime-local"
                  value={at}
                  onChange={(e) => setAt(e.target.value)}
                  className="h-10 min-w-0 flex-1 px-2 font-mono text-[13px] tabular-nums md:h-8 md:text-xs"
                />
                <Button
                  type="button"
                  className="h-10 px-3 text-xs md:h-8"
                  disabled={!at || at === once || at <= now}
                  onClick={() => {
                    onMove(at);
                    close();
                  }}
                >
                  Save
                </Button>
              </div>
            </>
          ) : (
            <ReminderForm
              timezone={timezone}
              initial={r}
              submitLabel="Save"
              onCancel={close}
              onSaved={() => {
                close();
                onSaved();
              }}
              save={edit}
            />
          )}
          <PickRow
            icon={<Trash2 />}
            className="text-destructive"
            onClick={() => {
              close();
              onRemove();
            }}
          >
            Remove
          </PickRow>
        </div>
      )}
    </PropPopover>
  );
}

// NewReminders is New card's reminders, made with the card: one button that
// says how many, its panel listing them over the picker.
export function NewReminders({
  due,
  reminders,
  max,
  now,
  layout,
  onAdd,
  onRemove,
}: {
  due: EditorDue | null;
  reminders: DueOffset[];
  max: number;
  now: string;
  layout: PropLayout;
  onAdd: (o: DueOffset) => void;
  onRemove: (o: DueOffset) => void;
}) {
  const at = (o: DueOffset) => ("at" in o ? o.at : due && reminderAt(due, o)) ?? "";
  const name = (o: DueOffset) => ("at" in o ? whenLabel(o.at, now) : describeOffset(o));
  return (
    <PropPopover
      label="Reminders"
      className="w-72"
      trigger={
        <PropButton
          icon={reminders.length ? <Bell /> : <BellPlus />}
          label={reminders.length ? `Reminders: ${reminders.map(name).join(", ")}` : "Reminder"}
          value={reminders.length === 0 ? undefined : reminders.length === 1 ? name(reminders[0]) : `${reminders.length} reminders`}
          layout={layout}
          hotkey="R"
        />
      }
    >
      {() => (
        <>
          {reminders.length > 0 && (
            <ul className="mb-1 border-b border-border pb-1">
              {reminders.map((o) => (
                <li key={describeOffset(o)}>
                  <PickRow icon={<Bell />} note="Remove" aria-label={`Remove “${describeOffset(o)}”`} onClick={() => onRemove(o)}>
                    {name(o)}
                  </PickRow>
                </li>
              ))}
            </ul>
          )}
          {reminders.length < max ? (
            <ReminderPicker
              key={reminders.length}
              due={due}
              taken={reminders.map(at)}
              now={now}
              onPick={(o) => !reminders.some((r) => sameOffset(r, o)) && onAdd(o)}
            />
          ) : (
            <p className="px-2 py-1.5 text-xs text-muted-foreground">A new card takes {max} at most.</p>
          )}
        </>
      )}
    </PropPopover>
  );
}
