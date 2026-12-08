import { nextDay } from "@/lib/calendar-feeds";
import type { KanbanBoard, KanbanCard, KanbanStatus } from "@/types/kanban";

// A due card is one card on the Kanban calendar: the card, the board it is
// on, and the day (YYYY-MM-DD, the owner's) and time (HH:MM, or null for a
// date-only due) it is due. start is the day it runs from: its due's start,
// else its due day.
export interface DueCard {
  card: KanbanCard;
  board: Pick<KanbanBoard, "id" | "name">;
  day: string;
  time: string | null;
  start: string;
}

const statusOrder: Record<KanbanStatus, number> = { in_progress: 0, todo: 1, done: 2 };

// dueCards gathers every board's dated, unarchived cards. coreban renders a
// moment due in the owner's zone, so its own date and time are the owner's.
export function dueCards(boards: { board: Pick<KanbanBoard, "id" | "name">; cards: KanbanCard[] }[]): DueCard[] {
  const out: DueCard[] = [];
  for (const { board, cards } of boards) {
    for (const card of cards) {
      if (!card.due || card.archived_at) continue;
      const [day, time] = "at" in card.due ? [card.due.at.slice(0, 10), card.due.at.slice(11, 16)] : [card.due.date, null];
      out.push({ card, board, day, time, start: card.due.start && card.due.start < day ? card.due.start : day });
    }
  }
  return out;
}

// byDueDay maps each day to the cards on it, from each one's start to its
// due: date-only dues first, then by time, unfinished before Done, then by
// title.
export function byDueDay(cards: DueCard[]): Map<string, DueCard[]> {
  const days = new Map<string, DueCard[]>();
  for (const c of cards) {
    for (let d = c.start; d <= c.day; d = nextDay(d)) days.set(d, [...(days.get(d) ?? []), c]);
  }
  for (const list of days.values()) {
    list.sort(
      (a, b) =>
        (a.time ?? "").localeCompare(b.time ?? "") ||
        statusOrder[a.card.status] - statusOrder[b.card.status] ||
        a.card.title.localeCompare(b.card.title),
    );
  }
  return days;
}

// isLate says an unfinished card's due has passed: a date-only due once its
// whole day is over, a moment once its minute is behind now (both the
// owner's wall clock, YYYY-MM-DDTHH:MM).
export function isLate(c: DueCard, wallNow: string): boolean {
  if (c.card.status === "done") return false;
  return c.time === null ? c.day < wallNow.slice(0, 10) : `${c.day}T${c.time}` < wallNow;
}
