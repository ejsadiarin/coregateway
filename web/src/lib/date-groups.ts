import { addDays, formatDay } from "@/lib/kanban-schedule";
import type { KanbanCard, KanbanDue } from "@/types/kanban";

// Cards in rows by date (coregateway#293, #297): Overdue, Today, Tomorrow,
// each day of the coming week, then the months after, then No date. The
// List view and the Graph view share it.

export interface DateGroup {
  key: string;
  name: string;
  // The day every card in it is due, when that is one day: a card added to
  // the group takes it.
  day?: string;
  cards: KanbanCard[];
}

export const dueDay = (due: KanbanDue): string => ("at" in due ? due.at.slice(0, 10) : due.date);
const dueSort = (due: KanbanDue) => ("at" in due ? due.at.slice(0, 16) : due.date);

const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// dateGroups sorts cards into their groups against today (YYYY-MM-DD in the
// owner's zone), earliest due first inside each; empty groups are left out.
// A done card is never overdue: one whose day has passed is under Done
// earlier, last. Cards without a date keep the order given.
export function dateGroups(cards: KanbanCard[], today: string): DateGroup[] {
  const year = today.slice(0, 4);
  const lastDay = addDays(today, 6);
  const groups = new Map<string, DateGroup & { order: string }>();
  const put = (order: string, group: Omit<DateGroup, "cards">, card: KanbanCard) => {
    const g = groups.get(group.key) ?? { ...group, order, cards: [] };
    g.cards.push(card);
    groups.set(group.key, g);
  };
  for (const card of cards) {
    if (!card.due) {
      put("8", { key: "none", name: "No date" }, card);
      continue;
    }
    const day = dueDay(card.due);
    if (day < today) {
      if (card.status === "done") put("9", { key: "earlier", name: "Done earlier" }, card);
      else put("0", { key: "overdue", name: "Overdue" }, card);
    } else if (day <= lastDay) {
      const name = day === today ? "Today" : day === addDays(today, 1) ? "Tomorrow" : formatDay(day, Number(day.slice(0, 4)));
      put(`1${day}`, { key: day === today ? "today" : day, name, day }, card);
    } else {
      const month = day.slice(0, 7);
      const name = monthNames[Number(month.slice(5)) - 1];
      const later = month <= lastDay.slice(0, 7);
      put(`2${month}`, { key: month, name: later ? `Later in ${name}` : month.startsWith(year) ? name : `${name} ${month.slice(0, 4)}` }, card);
    }
  }
  return [...groups.values()]
    .sort((a, b) => (a.order < b.order ? -1 : 1))
    .map(({ key, name, day, cards: list }) => ({
      key,
      name,
      ...(day && { day }),
      cards:
        key === "none"
          ? list
          : list
              .map((k, i) => ({ k, i, at: dueSort(k.due!) }))
              .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.i - b.i))
              .map(({ k }) => k),
    }));
}
