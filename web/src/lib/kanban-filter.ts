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
