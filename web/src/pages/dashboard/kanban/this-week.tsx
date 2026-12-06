import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, CalendarDays, Inbox, Star, Target } from "lucide-react";

import { usePageTitle } from "@/components/layout/page-title";
import { Button } from "@/components/ui/button";
import { useOutbox } from "@/contexts/outbox-context";
import { useUserTimezone } from "@/hooks/use-user-timezone";
import { fetchKanbanBoards, kanbanErrorText } from "@/lib/kanban";
import { cardDueLabel } from "@/lib/kanban-schedule";
import { fetchKanbanThisWeek, thisWeekKey, type KanbanThisWeek } from "@/lib/kanban-weeks";
import { weekLabel, weekRange, weekStatus } from "@/lib/weeks";
import { BoardColumns } from "./columns";
import { defaultBoardHint, defaultBoardOf, progressOf, progressText, readView, type Move } from "./board-logic";
import { BoardMark, ProgressRing } from "./kanban-ui";
import { BoardList } from "./list-view";
import { moveCard } from "./drop";
import { withQueuedBoard, withQueuedBoards, withQueuedWeek } from "./kanban-outbox";
import { useKanbanQueue } from "./use-kanban-queue";

// This week: the current week of every weekly board, each under its own
// columns with its goal (coreban ADR-0008). Cards move between columns as
// on their board; planning still happens on each board.

export default function KanbanThisWeekPage() {
  usePageTitle("This week");
  const weekQuery = useQuery({ queryKey: thisWeekKey, queryFn: fetchKanbanThisWeek });
  const data = weekQuery.data;
  // The default board (coreban doesn't say which on this page) leads.
  const outbox = useOutbox();
  const boardsQuery = useQuery({ queryKey: ["kanban", "boards"], queryFn: fetchKanbanBoards });
  const defaultId = defaultBoardOf(withQueuedBoards(boardsQuery.data, outbox.items))?.id;
  const weekBoards = data
    ? [...data.boards.filter((b) => b.id === defaultId), ...data.boards.filter((b) => b.id !== defaultId)]
    : [];
  const timezoneQuery = useUserTimezone();
  const tz = timezoneQuery.data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  // The board page's Board or List choice, kept on this device.
  const list = readView() === "list";
  const all = progressOf(data?.boards.flatMap((b) => (b.columns ?? []).flatMap((c) => c.cards ?? [])) ?? []);

  return (
    <div className="pb-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-4 py-2 md:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <CalendarDays className="h-5 w-5 text-muted-foreground" aria-hidden />
          <h1 className="text-base font-semibold tracking-tight md:text-lg">This week</h1>
          {data && (
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
              {weekLabel(data.week)} · {weekRange(data.week)}
            </span>
          )}
        </div>
        {data && data.boards.length > 0 && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground md:ml-auto">
            <ProgressRing done={all.done} total={all.total} />
            <span className="tabular-nums">{progressText(all.done, all.total)}</span>
            <span aria-hidden className="h-3 w-px bg-border" />
            <span className="tabular-nums">{weekStatus(data.week, new Date(), tz)}</span>
          </div>
        )}
        <p className="basis-full text-xs text-muted-foreground">
          Every weekly board's cards for this week. Move cards between columns here; plan them on their board.
        </p>
      </div>

      {weekQuery.isLoading && (
        <div className="mx-4 mt-6 h-64 animate-pulse rounded-xl bg-muted md:mx-6" aria-busy="true" />
      )}
      {weekQuery.error && !data && (
        <div className="mt-6 px-4 md:px-6">
          <p className="text-sm text-destructive">{kanbanErrorText(weekQuery.error, "Couldn't load this week")}</p>
          <Button variant="outline" className="mt-2 min-h-11" onClick={() => weekQuery.refetch()}>
            Retry
          </Button>
        </div>
      )}
      {data && data.boards.length === 0 && (
        <p className="mt-6 max-w-[65ch] px-4 text-sm text-muted-foreground md:px-6">
          No board runs weekly yet. Open a board and turn on Weekly to plan its cards week by week.
        </p>
      )}
      {data &&
        weekBoards.map((b) => (
          <WeekBoardSection key={b.id} board={b} week={data.week} list={list} isDefault={b.id === defaultId} />
        ))}
    </div>
  );
}

// WeekBoardSection is one weekly board's week: its goal and its columns.
function WeekBoardSection({
  board: fetched,
  week,
  list,
  isDefault,
}: {
  board: KanbanThisWeek["boards"][number];
  week: string;
  list: boolean;
  isDefault: boolean;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const outbox = useOutbox();
  const timezoneQuery = useUserTimezone();
  const [error, setError] = useState("");
  // Queued moves and goal edits show at once, as on the board itself.
  const board = withQueuedBoard(fetched, outbox.items, fetched.id) ?? fetched;
  const goal = withQueuedWeek({ week, goal: fetched.goal, retro: null }, outbox.items, fetched.id, week)?.goal;
  const columns = board.columns ?? [];
  const queue = useKanbanQueue(board.id, columns);
  const { done: doneCount, total: count } = progressOf(columns.flatMap((c) => c.cards ?? []));
  const headingId = `this-week-${board.id}`;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: thisWeekKey });
    void queryClient.invalidateQueries({ queryKey: ["kanban", "board", board.id] });
    void queryClient.invalidateQueries({ queryKey: ["kanban", "reminders"] });
  };
  // A queued move shows through the replay; without the queue, it applies
  // to the cached page at once and rolls back if coreban refuses.
  const move = useMutation({
    mutationFn: ({ cardId, columnId, index }: Move) => queue.moveCard(cardId, columnId, index),
    onMutate: async ({ cardId, columnId, index }) => {
      setError("");
      if (queue.enabled) return {};
      await queryClient.cancelQueries({ queryKey: thisWeekKey });
      const prev = queryClient.getQueryData<KanbanThisWeek>(thisWeekKey);
      if (prev) {
        queryClient.setQueryData<KanbanThisWeek>(thisWeekKey, {
          ...prev,
          boards: prev.boards.map((b) =>
            b.id === board.id && b.columns ? { ...b, columns: moveCard(b.columns, cardId, columnId, index) } : b,
          ),
        });
      }
      return { prev };
    },
    onError: (err, _move, ctx) => {
      if (!queue.enabled && ctx?.prev) queryClient.setQueryData(thisWeekKey, ctx.prev);
      setError(kanbanErrorText(err, "Couldn't move this card"));
    },
    onSettled: refresh,
  });
  const requestMove = (m: Move) => {
    if (moveCard(columns, m.cardId, m.columnId, m.index) === columns) return;
    move.mutate(m);
  };

  return (
    <section aria-labelledby={headingId} className="mt-6 flex flex-col">
      <div className="px-4 md:px-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <BoardMark name={board.name} />
          <h2 id={headingId} className="min-w-0 break-words text-[15px] font-semibold tracking-tight">
            {board.name}
          </h2>
          {isDefault && (
            <span
              className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-primary"
              title={defaultBoardHint}
            >
              <Star className="h-2.5 w-2.5 fill-current" aria-hidden />
              Default
            </span>
          )}
          <span className="flex items-center gap-1.5 text-xs tabular-nums text-muted-foreground">
            <ProgressRing done={doneCount} total={count} className="h-3.5 w-3.5" />
            {progressText(doneCount, count)}
          </span>
          <Button
            asChild
            variant="ghost"
            className="ml-auto h-11 text-xs text-muted-foreground hover:text-foreground md:h-8"
          >
            <Link to={`/dashboard/kanban/${board.id}`}>
              Open board
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </Button>
        </div>
        <p className="mt-1 flex items-center gap-2 text-[13px]">
          <Target
            className={goal ? "h-4 w-4 shrink-0 text-primary" : "h-4 w-4 shrink-0 text-muted-foreground"}
            aria-hidden
          />
          {goal ? (
            <span className="min-w-0 break-words font-medium">
              <span className="sr-only">Week goal: </span>
              <span>{goal}</span>
            </span>
          ) : (
            <span className="text-muted-foreground">No goal for this week.</span>
          )}
        </p>
        {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
      </div>
      {count === 0 ? (
        <div className="mx-4 mt-3 rounded-xl border border-dashed border-border p-4 md:mx-6">
          <p className="text-sm text-muted-foreground">Nothing planned into this week.</p>
          <Button asChild variant="outline" className="mt-3 min-h-11">
            <Link to={`/dashboard/kanban/${board.id}?backlog`}>
              <Inbox className="h-4 w-4" aria-hidden />
              Plan from the Backlog
            </Link>
          </Button>
        </div>
      ) : list ? (
        <BoardList
          className="mt-3"
          columnHeading="h3"
          columns={columns}
          dueLabel={(card) => cardDueLabel(card, new Date(), timezoneQuery.data?.timezone)}
          onOpenCard={(id) => navigate(`/dashboard/kanban/${board.id}?card=${encodeURIComponent(id)}`)}
          onMove={requestMove}
          onDragStart={() => setError("")}
        />
      ) : (
        <BoardColumns
          className="mt-3"
          columnHeading="h3"
          columns={columns}
          dueLabel={(card) => cardDueLabel(card, new Date(), timezoneQuery.data?.timezone)}
          onOpenCard={(id) => navigate(`/dashboard/kanban/${board.id}?card=${encodeURIComponent(id)}`)}
          onMove={requestMove}
          onDragStart={() => setError("")}
        />
      )}
    </section>
  );
}
