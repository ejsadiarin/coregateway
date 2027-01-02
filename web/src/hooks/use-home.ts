import { useQuery } from "@tanstack/react-query";
import { parseISO } from "date-fns";
import { ownerDay, ownerToday } from "@/lib/owner-day";
import { fetchFeed, feedKey } from "@/lib/feed";
import { fetchKanbanBoard, fetchKanbanBoards, fetchKanbanReminders } from "@/lib/kanban";
import type { Note } from "@/types/feed";
import type { KanbanCard, KanbanReminder } from "@/types/kanban";

export const homeKeys = {
  latestNotes: () => [...feedKey, "latest"] as const,
  dueToday: () => ["coreban", "home", "due-today"] as const,
};

export interface DueCard extends KanbanCard {
  boardName: string;
}

export interface DueToday {
  reminders: KanbanReminder[];
  cards: DueCard[];
}

function dueOn(card: KanbanCard, today: string): boolean {
  if (!card.due) return false;
  return ("date" in card.due ? card.due.date : ownerDay(parseISO(card.due.at))) === today;
}

const LATEST = 3;

// useLatestNotes reads the newest things the owner wrote, for Home: plain
// notes and pages. A note standing for an expense, income, card or reminder
// says nothing on its own, so it is passed over (coregateway#240), however
// many of them come first.
export function useLatestNotes() {
  return useQuery<Note[]>({
    queryKey: homeKeys.latestNotes(),
    queryFn: async () => {
      const written: Note[] = [];
      let before: string | undefined;
      do {
        // "notes" leaves out the budget's; a page is oldest first.
        const page = await fetchFeed(before, "notes");
        written.push(...page.notes.filter((note) => !note.link && !note.archived_at).reverse());
        before = page.older ?? undefined;
      } while (before && written.length < LATEST);
      return written.slice(0, LATEST);
    },
    staleTime: 60000,
    retry: false,
  });
}

// useDueToday combines today's reminders with cards due today across the
// owner's boards. One unreadable board is skipped rather than failing the
// whole section.
export function useDueToday() {
  return useQuery<DueToday>({
    queryKey: homeKeys.dueToday(),
    queryFn: async () => {
      const today = ownerToday();
      const [reminders, boards] = await Promise.all([
        fetchKanbanReminders(),
        fetchKanbanBoards(),
      ]);
      const loaded = await Promise.allSettled(boards.map((board) => fetchKanbanBoard(board.id)));

      const cards: DueCard[] = [];
      for (const result of loaded) {
        if (result.status !== "fulfilled") continue;
        const board = result.value;
        for (const column of board.columns ?? []) {
          for (const card of column.cards ?? []) {
            if (card.archived_at || card.status === "done" || !dueOn(card, today)) continue;
            cards.push({ ...card, boardName: board.name });
          }
        }
      }

      return {
        reminders: reminders.filter(
          (reminder) => reminder.next_fire_at && ownerDay(parseISO(reminder.next_fire_at)) === today,
        ),
        cards,
      };
    },
    staleTime: 60000,
    retry: false,
  });
}
