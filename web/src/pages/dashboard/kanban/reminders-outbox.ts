import type { OutboxItem } from "@/lib/outbox";
import { ordered, outboxKey } from "@/lib/outbox";
import type { FeedNote } from "@/lib/kanban";
import type {
  KanbanDue,
  KanbanReminder,
  KanbanReminderEdit,
  KanbanSchedule,
  KanbanScheduleInput,
  KanbanWeekday,
} from "@/types/kanban";
import { newId } from "@/lib/new-id";

// Reminders through the Outbox queue (coregateway#98, coreban ADR-0007):
// a reminder is made with the web's id and when the device made it; one on
// a card waits for the card. A reminder made offline whose time passes
// before it syncs is sent once late within a day, and not at all after that
// (coreban ADR-0002).

export const REMINDERS_PATH = "/api/coreban/reminders";

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const utc = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const dayDiff = (a: string, b: string) => Math.round((utc(a) - utc(b)) / 86_400_000);
const weekdayOf = (date: string) =>
  (["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as KanbanWeekday[])[new Date(utc(date)).getUTCDay()];

// nextFireAt is the first time a schedule fires after made, in the device's
// zone; coreban works it out again in the owner's zone when it syncs.
export function nextFireAt(schedule: KanbanSchedule, made: Date): string | null {
  const after = (at: Date) => (at.getTime() > made.getTime() ? at : null);
  if (schedule.kind === "once") {
    const at = new Date(schedule.at);
    return Number.isNaN(at.getTime()) ? null : at.toISOString();
  }
  for (let i = 0; i <= 366; i++) {
    const day = ymd(new Date(made.getFullYear(), made.getMonth(), made.getDate() + i));
    const fires =
      schedule.kind === "daily" ||
      (schedule.kind === "weekly" && schedule.weekdays.includes(weekdayOf(day))) ||
      (schedule.kind === "every" &&
        day >= schedule.from &&
        dayDiff(day, schedule.from) % Math.max(1, schedule.days) === 0);
    if (!fires) continue;
    const at = after(new Date(`${day}T${schedule.time}:00`));
    if (at) return at.toISOString();
  }
  return null;
}

// dueSchedule is a card's due as the one-off schedule a "Due reminder"
// stands for while it waits: 09:00 on a date-only due, else its instant.
export function dueSchedule(due: KanbanDue | null): KanbanSchedule | null {
  if (!due) return null;
  return "date" in due ? { kind: "once", at: `${due.date}T09:00` } : { kind: "once", at: due.at };
}

// queuedReminder is the reminder the list shows before coreban has it.
export function queuedReminder({
  id,
  message,
  schedule,
  card,
  now,
}: {
  id: string;
  message: string;
  schedule: KanbanSchedule;
  card?: KanbanReminder["card"];
  now: Date;
}): KanbanReminder {
  const at = now.toISOString();
  return {
    id,
    message: message.trim() || card?.title || "",
    schedule,
    next_fire_at: nextFireAt(schedule, now),
    paused: null,
    last_delivery: null,
    card: card ?? null,
    created_at: at,
    updated_at: at,
    queued: { state: "waiting" },
  };
}

export interface ReminderShows {
  reminder: KanbanReminder;
}

function write({
  account,
  recordId,
  kind,
  method,
  path,
  body,
  shows,
  after,
  now,
  seq,
}: {
  account: string;
  recordId: string;
  op: string;
  kind: OutboxItem["kind"];
  method: OutboxItem["method"];
  path: string;
  body?: unknown;
  shows: ReminderShows;
  after: string[];
  now: Date;
  seq: number;
}): OutboxItem {
  return {
    key: outboxKey(account, recordId),
    id: recordId,
    account,
    kind,
    method,
    path,
    body: body ?? {},
    shows,
    after,
    made_at: now.toISOString(),
    seq,
    state: "waiting",
    attempts: 0,
  };
}

export function reminderCreateItem({
  account,
  reminder,
  schedule,
  note,
  now,
  seq,
}: {
  account: string;
  reminder: KanbanReminder;
  // schedule is what coreban is sent; a due reminder is sent as "due".
  schedule: KanbanScheduleInput;
  note?: FeedNote;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: reminder.id,
    op: "create",
    kind: "kanban-reminder",
    method: "POST",
    path: REMINDERS_PATH,
    body: {
      id: reminder.id,
      message: reminder.message,
      schedule,
      ...(reminder.card && { card_id: reminder.card.id }),
      ...(note && { note }),
      edited_at: now.toISOString(),
    },
    shows: { reminder },
    after: [
      ...(reminder.card ? [reminder.card.id] : []),
      ...(typeof note === "string" ? [note] : []),
    ],
    now,
    seq,
  });
}

export function reminderEditItem({
  account,
  reminder,
  edit,
  now,
  seq,
}: {
  account: string;
  reminder: KanbanReminder;
  edit: KanbanReminderEdit;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: `${reminder.id}:edit:${seq}:${newId()}`,
    op: "edit",
    kind: "kanban-reminder-edit",
    method: "PATCH",
    path: `${REMINDERS_PATH}/${reminder.id}`,
    body: { ...edit, edited_at: now.toISOString() },
    shows: { reminder },
    after: [reminder.id, ...(reminder.card ? [reminder.card.id] : [])],
    now,
    seq,
  });
}

export function reminderDeleteItem({
  account,
  reminder,
  now,
  seq,
}: {
  account: string;
  reminder: KanbanReminder;
  now: Date;
  seq: number;
}): OutboxItem {
  return write({
    account,
    recordId: `${reminder.id}:delete:${seq}:${newId()}`,
    op: "delete",
    kind: "kanban-reminder-delete",
    method: "DELETE",
    path: `${REMINDERS_PATH}/${reminder.id}`,
    shows: { reminder },
    after: [reminder.id, ...(reminder.card ? [reminder.card.id] : [])],
    now,
    seq,
  });
}

// withQueuedReminders applies queued creates, edits and deletes to the list
// the page has, or only to one card's list (cardId). A refused delete shows
// the reminder again as couldn't send.
export function withQueuedReminders(
  reminders: KanbanReminder[] | undefined,
  items: OutboxItem[],
  cardId?: string,
): KanbanReminder[] | undefined {
  const writes = ordered(items).filter((i) => {
    if (!i.kind.startsWith("kanban-reminder")) return false;
    const shows = i.shows as ReminderShows | undefined;
    return shows?.reminder !== undefined;
  });
  if (writes.length === 0) return reminders;
  let list = [...(reminders ?? [])];
  // Reminders still waiting to be created: an edit to one is part of a new
  // reminder, so a recurring one sends late too (queuedReminderNote).
  const creating = new Set(
    writes.filter((i) => i.kind === "kanban-reminder").map((i) => (i.shows as ReminderShows).reminder.id),
  );
  for (const item of writes) {
    // A refused edit or delete did not happen; a 404 keeps the item so its
    // content can be copied (ADR-0009, decision 4).
    if (item.kind !== "kanban-reminder" && item.state === "refused" && item.status !== 404) continue;
    const reminder = (item.shows as ReminderShows).reminder;
    const isEdit = item.kind === "kanban-reminder-edit";
    const mark = {
      state: item.state,
      ...(item.reason && { reason: item.reason }),
      ...(isEdit && !creating.has(reminder.id) && { edit: true as const }),
    };
    // An edit shows only what it changed over the list's reminder, so a
    // newer change from elsewhere isn't hidden while it waits.
    const current = list.find((r) => r.id === reminder.id);
    const body = item.body as KanbanReminderEdit;
    const queued = (
      isEdit && current
        ? {
            ...current,
            ...(body.message !== undefined && { message: reminder.message }),
            ...(body.schedule !== undefined && { schedule: reminder.schedule, next_fire_at: reminder.next_fire_at }),
            ...(body.card_id !== undefined && { card: reminder.card }),
            queued: mark,
          }
        : { ...reminder, queued: mark }
    ) as KanbanReminder;
    if (item.kind === "kanban-reminder-delete") {
      if (item.state === "refused") {
        if (!list.some((r) => r.id === reminder.id)) list = [queued, ...list];
        else list = list.map((r) => (r.id === reminder.id ? queued : r));
      } else {
        list = list.filter((r) => r.id !== reminder.id);
      }
      continue;
    }
    list = list.some((r) => r.id === reminder.id)
      ? list.map((r) => (r.id === reminder.id ? queued : r))
      : [queued, ...list];
  }
  return cardId ? list.filter((r) => r.card?.id === cardId) : list;
}
