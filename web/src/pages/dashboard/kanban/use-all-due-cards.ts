import { useQueries, useQuery } from "@tanstack/react-query";

import { dueCards } from "@/lib/due-calendar";
import { fetchKanbanBoards, fetchKanbanCards } from "@/lib/kanban";

// useAllDueCards is every board's dated cards, for a calendar of them all
// (the Calendar page, and Home's): what's loaded so far, whether some is
// still loading, the first error, and a way to retry what failed.
export function useAllDueCards() {
  const boardsQuery = useQuery({ queryKey: ["kanban", "boards"], queryFn: fetchKanbanBoards });
  // Only boards coreban has: one still in the Outbox has no cards to list.
  const boards = (boardsQuery.data ?? []).filter((b) => b.created_at);
  const cardQueries = useQueries({
    queries: boards.map((b) => ({
      queryKey: ["kanban", "board", b.id, "cards"],
      queryFn: () => fetchKanbanCards(b.id),
    })),
  });
  return {
    cards: dueCards(cardQueries.map((q, i) => ({ board: boards[i], cards: q.data ?? [] }))),
    // Open cards with no date, for the Calendar's tray: not Done, not
    // archived, not a subtask (it goes with its parent).
    undated: cardQueries.flatMap((q, i) =>
      (q.data ?? [])
        .filter((c) => !c.due && !c.archived_at && c.status !== "done" && !c.parent_id)
        .map((card) => ({ card, board: boards[i] })),
    ),
    loading: boardsQuery.isLoading || cardQueries.some((q) => q.isLoading),
    failed: boardsQuery.error ?? cardQueries.find((q) => q.error)?.error,
    retry: () => {
      void boardsQuery.refetch();
      cardQueries.forEach((q) => q.error && void q.refetch());
    },
  };
}
