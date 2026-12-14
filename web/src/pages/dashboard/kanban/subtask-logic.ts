import type { KanbanCard, KanbanStatus, KanbanSubtask } from "@/types/kanban";

// The order a card picker lists cards in: what's in progress first, then
// what's still to do, then what's done (coregateway#182).
const statusRank: Record<KanbanStatus, number> = { in_progress: 0, todo: 1, done: 2 };

// byStatus sorts cards In progress, Todo, Done, keeping the board's order
// within each.
export function byStatus<T extends { status: KanbanStatus }>(cards: T[]): T[] {
  return cards
    .map((c, i) => ({ c, i }))
    .sort((a, b) => statusRank[a.c.status] - statusRank[b.c.status] || a.i - b.i)
    .map(({ c }) => c);
}

// under reports whether card sits under ancestor, at any depth, by the
// cards' parent_id links.
export function under(card: string, ancestor: string, cards: KanbanCard[]): boolean {
  const parentOf = new Map(cards.map((k) => [k.id, k.parent_id ?? null]));
  const seen = new Set<string>();
  for (let at = parentOf.get(card) ?? null; at && !seen.has(at); at = parentOf.get(at) ?? null) {
    if (at === ancestor) return true;
    seen.add(at);
  }
  return false;
}

// parentOptions are the cards card could sit under: any other card of the
// board that isn't one of its own subtasks (coreban#73), status first.
export function parentOptions(card: KanbanCard, cards: KanbanCard[]): KanbanCard[] {
  return byStatus(cards.filter((k) => k.id !== card.id && k.id !== card.parent_id && !under(k.id, card.id, cards)));
}

// subtaskOptions are the cards that could go under card: any other card
// not already directly under it and not above it (that would be a cycle).
export function subtaskOptions(card: KanbanCard, cards: KanbanCard[]): KanbanCard[] {
  return byStatus(cards.filter((k) => k.id !== card.id && k.parent_id !== card.id && !under(card.id, k.id, cards)));
}

// progress counts a card's direct subtasks done and in progress.
export function progress(subtasks: KanbanSubtask[] | undefined) {
  const all = subtasks ?? [];
  return {
    total: all.length,
    done: all.filter((s) => s.status === "done").length,
    inProgress: all.filter((s) => s.status === "in_progress").length,
  };
}
