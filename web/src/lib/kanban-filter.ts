import type { KanbanCard, KanbanColumn } from "@/types/kanban";

// A board's filter: words to find in a card's title or description, and the
// labels (by id) a card must have one of. Empty, it shows every card.
export interface KanbanFilter {
  text: string;
  labels: string[];
}

export const noFilter: KanbanFilter = { text: "", labels: [] };

export const isFiltering = (f: KanbanFilter) => f.text.trim() !== "" || f.labels.length > 0;

// cardMatches is whether the card shows under the filter: every word of its
// text somewhere in the title or description, ignoring case, and one of its
// labels when labels are chosen.
export function cardMatches(card: KanbanCard, f: KanbanFilter): boolean {
  const words = f.text.toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = `${card.title}\n${card.description}`.toLowerCase();
  if (!words.every((w) => haystack.includes(w))) return false;
  return f.labels.length === 0 || card.labels.some((l) => f.labels.includes(l.id));
}

// filterColumns keeps every column with only its matching cards; with no
// filter it returns the columns as they are.
export function filterColumns(columns: KanbanColumn[], f: KanbanFilter): KanbanColumn[] {
  if (!isFiltering(f)) return columns;
  return columns.map((c) => ({ ...c, cards: (c.cards ?? []).filter((k) => cardMatches(k, f)) }));
}

// boardColumns is the columns as the board shows them (coregateway#187):
// under the filter, and, unless subtasks are shown, without the cards
// whose parent is on the board too, which show inside it. A subtask whose
// parent isn't there (in another week, or archived) shows, so no card is
// lost. A hidden subtask the filter matches shows the card it is under.
// "dated" shows the subtasks with a date of their own, for a list by date.
export function boardColumns(columns: KanbanColumn[], f: KanbanFilter, showSubtasks: boolean | "dated"): KanbanColumn[] {
  const all = columns.flatMap((c) => c.cards ?? []);
  const byId = new Map(all.map((k) => [k.id, k]));
  const hidden = (k: KanbanCard) => showSubtasks !== true && !(showSubtasks && k.due) && !!k.parent_id && byId.has(k.parent_id);
  if (!isFiltering(f)) {
    if (!all.some(hidden)) return columns;
    return columns.map((c) => ({ ...c, cards: (c.cards ?? []).filter((k) => !hidden(k)) }));
  }
  // The card shown for k: k, or the nearest card above it that shows.
  const shownFor = (k: KanbanCard) => {
    let at = k;
    for (let steps = 0; hidden(at) && steps < all.length; steps++) at = byId.get(at.parent_id!)!;
    return at.id;
  };
  const matched = new Set(all.filter((k) => cardMatches(k, f)).map(shownFor));
  return columns.map((c) => ({ ...c, cards: (c.cards ?? []).filter((k) => !hidden(k) && matched.has(k.id)) }));
}
