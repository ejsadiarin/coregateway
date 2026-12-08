import type { EditorDue } from "@/lib/due-reminders";
import { toInputValue } from "@/lib/kanban-schedule";
import type { KanbanDue } from "@/types/kanban";

// A card's dates as New card and the card editor edit them: its due day,
// a time on it or "" for the whole day, and the day it starts from when it
// is a range (coreban#62), else null. No date at all is null.
export interface CardDates {
  due: string;
  time: string;
  start: string | null;
}

// datesOf reads a card's due into the editor's dates.
export function datesOf(due: KanbanDue | null | undefined): CardDates | null {
  if (!due) return null;
  const start = due.start ?? null;
  if ("at" in due) {
    const v = toInputValue(due.at);
    return { due: v.slice(0, 10), time: v.slice(11, 16), start };
  }
  return { due: due.date, time: "", start };
}

// dueOf is the due the dates make. A range starting on its due's day is
// no range: the start is dropped.
export function dueOf(d: CardDates | null): KanbanDue | null {
  if (!d) return null;
  const base = d.time ? { at: `${d.due}T${d.time}` } : { date: d.due };
  return d.start && d.start < d.due ? { ...base, start: d.start } : base;
}

// editorDueOf is the due as the reminder pickers read it.
export function editorDueOf(d: CardDates | null): EditorDue | null {
  if (!d) return null;
  return d.time ? { kind: "at", value: `${d.due}T${d.time}` } : { kind: "date", value: d.due };
}
