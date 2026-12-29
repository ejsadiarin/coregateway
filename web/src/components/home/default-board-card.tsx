import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Star } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useOutbox } from "@/contexts/outbox-context";
import { homeKeys } from "@/hooks/use-home";
import { useUserTimezone } from "@/hooks/use-user-timezone";
import { fetchKanbanBoard, fetchKanbanBoards, kanbanErrorText } from "@/lib/kanban";
import { cardDueLabel } from "@/lib/kanban-schedule";
import { thisWeekKey } from "@/lib/kanban-weeks";
import { defaultBoardOf, progressOf, progressText, readShowSubtasks, readView, type Move } from "@/pages/dashboard/kanban/board-logic";
import { boardColumns, noFilter } from "@/lib/kanban-filter";
import { BoardColumns } from "@/pages/dashboard/kanban/columns";
import { fullIndex, moveCard } from "@/pages/dashboard/kanban/drop";
import { withQueuedBoard, withQueuedBoards } from "@/pages/dashboard/kanban/kanban-outbox";
import { BoardMark, ProgressRing } from "@/pages/dashboard/kanban/kanban-ui";
import { BoardList } from "@/pages/dashboard/kanban/list-view";
import { useKanbanQueue } from "@/pages/dashboard/kanban/use-kanban-queue";
import type { KanbanBoard } from "@/types/kanban";

// DefaultBoardCard is the default board on Home: the same board, read and
// moved through the same cache as its own page, so a change on either shows
// on both.
export function DefaultBoardCard({ className }: { className?: string }) {
  const outbox = useOutbox();
  const boardsQuery = useQuery({ queryKey: ["kanban", "boards"], queryFn: fetchKanbanBoards });
  const boards = withQueuedBoards(boardsQuery.data, outbox.items);
  const board = defaultBoardOf(boards);

  return (
    <Card className={className}>
      {board ? (
        <DefaultBoard id={board.id} name={board.name} />
      ) : (
        <>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Default board</CardTitle>
          </CardHeader>
          <CardContent>
            {boardsQuery.isLoading ? (
              <div className="h-24 animate-pulse rounded bg-muted" aria-busy="true" />
            ) : boardsQuery.error && !boards ? (
              <p className="text-sm text-muted-foreground">Couldn't load your boards.</p>
            ) : (
              <p className="text-sm text-muted-foreground">
                {boards?.length ? "Star a board to show it here. " : "No boards yet. "}
                <Link to="/dashboard/kanban" state={{ allBoards: true }} className="text-primary hover:underline">
                  Boards
                </Link>
              </p>
            )}
          </CardContent>
        </>
      )}
    </Card>
  );
}

function DefaultBoard({ id, name }: { id: string; name: string }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const outbox = useOutbox();
  const timezoneQuery = useUserTimezone();
  const [error, setError] = useState("");
  // The board page's key for the current week, so both read one cache.
  const boardKey = ["kanban", "board", id];
  const boardQuery = useQuery({ queryKey: boardKey, queryFn: () => fetchKanbanBoard(id) });
  const board = withQueuedBoard(boardQuery.data, outbox.items, id);
  const columns = board?.columns ?? [];
  const queue = useKanbanQueue(id, columns);
  // As the board shows it: subtasks inside their parents unless shown, so
  // the counts here match the board's.
  const shown = boardColumns(columns, noFilter, readShowSubtasks());
  const { done, total } = progressOf(shown.flatMap((c) => c.cards ?? []));
  const list = readView() === "list";

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: boardKey });
    void queryClient.invalidateQueries({ queryKey: thisWeekKey });
    void queryClient.invalidateQueries({ queryKey: ["kanban", "boards"] });
    void queryClient.invalidateQueries({ queryKey: ["kanban", "reminders"] });
    void queryClient.invalidateQueries({ queryKey: homeKeys.dueToday() });
  };
  // As on the board: a queued move shows through the replay; without the
  // queue it applies to the cached board at once and rolls back on refusal.
  const move = useMutation({
    mutationFn: ({ cardId, columnId, index }: Move) => queue.moveCard(cardId, columnId, index),
    onMutate: async ({ cardId, columnId, index }) => {
      setError("");
      if (queue.enabled) return {};
      await queryClient.cancelQueries({ queryKey: boardKey });
      const prev = queryClient.getQueryData<KanbanBoard>(boardKey);
      if (prev?.columns) {
        queryClient.setQueryData<KanbanBoard>(boardKey, { ...prev, columns: moveCard(prev.columns, cardId, columnId, index) });
      }
      return { prev };
    },
    onError: (err, _move, ctx) => {
      if (!queue.enabled && ctx?.prev) queryClient.setQueryData(boardKey, ctx.prev);
      setError(kanbanErrorText(err, "Couldn't move this card"));
    },
    onSettled: refresh,
  });
  const requestMove = (shownMove: Move) => {
    const ids = (cols: typeof columns) => (cols.find((c) => c.id === shownMove.columnId)?.cards ?? []).map((k) => k.id);
    const m = shown === columns ? shownMove : { ...shownMove, index: fullIndex(ids(columns), ids(shown), shownMove.cardId, shownMove.index) };
    if (moveCard(columns, m.cardId, m.columnId, m.index) === columns) return;
    move.mutate(m);
  };
  const shared = {
    className: "mt-1 max-h-[32rem]",
    columnHeading: "h3" as const,
    columns: shown,
    loading: boardQuery.isLoading && !board,
    dueLabel: (card: Parameters<typeof cardDueLabel>[0]) => cardDueLabel(card, new Date(), timezoneQuery.data?.timezone),
    onOpenCard: (cardId: string) => navigate(`/dashboard/kanban/${id}?card=${encodeURIComponent(cardId)}`),
    onMove: requestMove,
    onDragStart: () => setError(""),
  };

  return (
    <>
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <BoardMark name={board?.name ?? name} />
            <CardTitle className="truncate text-sm font-medium">{board?.name ?? name}</CardTitle>
            <Star className="h-3 w-3 shrink-0 fill-primary text-primary" aria-label="Default board" />
            {board && (
              <span className="hidden items-center gap-1.5 text-xs tabular-nums text-muted-foreground sm:flex">
                <ProgressRing done={done} total={total} className="h-3.5 w-3.5" />
                {progressText(done, total)}
              </span>
            )}
          </div>
          <Link
            to={`/dashboard/kanban/${id}`}
            className="flex shrink-0 items-center gap-1 text-xs text-primary hover:underline"
          >
            Open board <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardHeader>
      <CardContent className="px-0 pb-0">
        {boardQuery.error && !board ? (
          <p className="px-6 pb-6 text-sm text-muted-foreground">
            {kanbanErrorText(boardQuery.error, "Couldn't load this board.")}
          </p>
        ) : list ? (
          <BoardList boardId={board?.id ?? ""} {...shared} />
        ) : (
          <BoardColumns {...shared} />
        )}
      </CardContent>
    </>
  );
}
