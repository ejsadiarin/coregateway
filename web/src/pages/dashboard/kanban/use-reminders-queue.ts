import { useAuth } from "@/contexts/auth-context";
import { useOutbox } from "@/contexts/outbox-context";
import {
  createKanbanReminder,
  deleteKanbanReminder,
  editKanbanReminder,
  KanbanRequestError,
  type FeedNote,
} from "@/lib/kanban";
import type { OutboxItem } from "@/lib/outbox";
import { nextSeq } from "@/lib/outbox-notes";
import { newId } from "@/lib/new-id";
import { enqueueChecked } from "@/lib/outbox-check";
import type {
  KanbanCard,
  KanbanDue,
  KanbanReminder,
  KanbanReminderEdit,
  KanbanSchedule,
  KanbanScheduleInput,
} from "@/types/kanban";
import {
  dueSchedule,
  nextFireAt,
  queuedReminder,
  reminderCreateItem,
  reminderDeleteItem,
  reminderEditItem,
} from "./reminders-outbox";

// Reminder writes, through the Outbox when this account can queue. A
// reminder on a card waits for the card (coregateway#98).

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const displaySchedule = (input: KanbanScheduleInput, made: Date, due: KanbanDue | null): KanbanSchedule | null => {
  if (input.kind === "due") return dueSchedule(due);
  if (input.kind === "every" && !input.from) return { ...input, from: ymd(made) };
  return input as KanbanSchedule;
};

export function useRemindersQueue() {
  const { user } = useAuth();
  const outbox = useOutbox();
  const account = user?.id;
  const enabled = outbox.enabled && !!account;
  const send = (item: OutboxItem) => enqueueChecked(item, outbox);

  return {
    enabled,
    async create({
      message,
      schedule,
      card,
      due,
      note,
    }: {
      message: string;
      schedule: KanbanScheduleInput;
      card?: KanbanCard | null;
      due?: KanbanDue | null;
      note?: FeedNote;
    }): Promise<KanbanReminder> {
      if (!enabled) {
        return createKanbanReminder({
          message,
          schedule,
          ...(card && { card_id: card.id }),
          ...(note && { note }),
        });
      }
      const made = new Date();
      const shown = displaySchedule(schedule, made, due ?? null);
      if (!shown) throw new KanbanRequestError("saving", 400, "Give the card a due date first.");
      const reminder = queuedReminder({
        id: newId(),
        message,
        schedule: shown,
        ...(card && { card: { id: card.id, board_id: card.board_id, title: card.title } }),
        now: made,
      });
      await send(reminderCreateItem({ account: account!, reminder, schedule, note, now: made, seq: nextSeq() }));
      return reminder;
    },

    async edit(reminder: KanbanReminder, edit: KanbanReminderEdit): Promise<KanbanReminder> {
      if (!enabled) return editKanbanReminder(reminder.id, edit);
      const made = new Date();
      const schedule = edit.schedule ? displaySchedule(edit.schedule, made, null) ?? reminder.schedule : reminder.schedule;
      const updated: KanbanReminder = {
        ...reminder,
        ...(edit.message !== undefined && { message: edit.message }),
        ...(edit.schedule && { schedule, next_fire_at: nextFireAt(schedule, made) }),
        ...(edit.card_id !== undefined && { card: edit.card_id ? reminder.card : null }),
        queued: { state: "waiting" },
        updated_at: made.toISOString(),
      };
      await send(reminderEditItem({ account: account!, reminder: updated, edit, now: made, seq: nextSeq() }));
      return updated;
    },

    async remove(reminder: KanbanReminder): Promise<void> {
      if (!enabled) return deleteKanbanReminder(reminder.id);
      await send(reminderDeleteItem({ account: account!, reminder, now: new Date(), seq: nextSeq() }));
    },
  };
}
