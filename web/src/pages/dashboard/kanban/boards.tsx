import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { BellRing, CalendarDays, CalendarRange, Pencil, Plus, Settings, SquareKanban, Star, Trash2 } from "lucide-react";
import { fetchKanbanBoards } from "@/lib/kanban";
import { useOutbox } from "@/contexts/outbox-context";
import { primary } from "@/lib/outbox";
import { cn } from "@/lib/utils";
import { OutboxCount } from "@/pages/dashboard/feed/outbox-list";
import { useKanbanBoardsQueue } from "./use-kanban-queue";
import { withQueuedBoards } from "./kanban-outbox";
import { defaultBoardHint, defaultBoardOf, defaultFirst, opensDefault, readOpenDefault, timeAgo } from "./board-logic";
import { BoardMark, ProgressBar } from "./kanban-ui";
import type { KanbanBoard } from "@/types/kanban";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { HoldToConfirm } from "@/components/ui/hold-to-confirm";

const boardsKey = ["kanban", "boards"];

// The table's columns: name, cadence, progress, created, actions. Below md
// a row keeps name and actions, with cadence and progress on a line under
// the name. Each part renders once and takes its place by grid area.
const columnsMd = "md:grid-cols-[minmax(0,1fr)_120px_200px_128px_104px] md:gap-x-4";
const rowGrid = cn(
  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 [grid-template-areas:'name_actions'_'meta_meta']",
  columnsMd,
  "md:[grid-template-areas:'name_runs_progress_created_actions']",
);

export default function KanbanBoardsPage() {
  const queryClient = useQueryClient();
  const [newName, setNewName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameName, setRenameName] = useState("");
  const [deleting, setDeleting] = useState<KanbanBoard | null>(null);
  const [actionError, setActionError] = useState("");

  const boardsQuery = useQuery({ queryKey: boardsKey, queryFn: fetchKanbanBoards });
  const outbox = useOutbox();
  const queue = useKanbanBoardsQueue();
  const refresh = () => queryClient.invalidateQueries({ queryKey: boardsKey });
  const fail = (fallback: string) => (err: unknown) => setActionError(err instanceof Error ? err.message : fallback);

  const createMutation = useMutation({
    // A lone board is the default; it stays so once a second board joins it.
    mutationFn: async (name: string) => {
      if (boards?.length === 1 && !boards[0].default) await queue.setDefault(boards[0].id, true);
      return queue.create(name);
    },
    onSuccess: () => {
      setNewName("");
      refresh();
    },
    onError: fail("Couldn't create this board"),
  });

  const renameMutation = useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => queue.rename(id, name),
    onSuccess: () => {
      setRenamingId(null);
      refresh();
    },
    onError: fail("Couldn't rename this board"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => queue.remove(id),
    onSuccess: () => {
      setDeleting(null);
      refresh();
    },
    onError: (err) => {
      setDeleting(null);
      fail("Couldn't delete this board")(err);
    },
  });
  const defaultMutation = useMutation({
    mutationFn: ({ id, on }: { id: string; on: boolean }) => queue.setDefault(id, on),
    onMutate: () => setActionError(""),
    onSettled: refresh,
    onError: fail("Couldn't change the default board"),
  });
  const queued = primary(outbox.items).filter((i) => i.kind.startsWith("kanban-board"));

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (createMutation.isPending) return;
    if (!name) {
      setActionError("Name the board first.");
      return;
    }
    setActionError("");
    createMutation.mutate(name);
  };

  const startRename = (board: KanbanBoard) => {
    setActionError("");
    setRenamingId(board.id);
    setRenameName(board.name);
  };

  const handleRename = (id: string) => {
    const name = renameName.trim();
    if (renameMutation.isPending) return;
    if (!name) {
      setActionError("Name the board first.");
      return;
    }
    setActionError("");
    renameMutation.mutate({ id, name });
  };

  const queuedBoards = withQueuedBoards(boardsQuery.data, outbox.items);
  const boards = queuedBoards && defaultFirst(queuedBoards);
  const defaultId = defaultBoardOf(boards)?.id;
  // The only board is the default and can't be unset.
  const lone = boards?.length === 1;
  const now = new Date();
  const isEmpty = boards !== undefined && boards.length === 0;
  // Settings' "Open the default board": Kanban goes straight to it, unless
  // the way here asked for the list.
  const location = useLocation();
  const [openDefault] = useState(readOpenDefault);
  const straightTo = opensDefault(openDefault, location.state, boards);

  // The view's one create action: a row atop the table, or inside the empty
  // state when there are no boards yet.
  const createForm = (
    <form onSubmit={handleCreate} className="flex w-full items-center gap-2">
      <label htmlFor="kanban-new-board" className="sr-only">
        New board
      </label>
      <span
        aria-hidden
        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-dashed border-border text-muted-foreground"
      >
        <Plus className="h-3.5 w-3.5" />
      </span>
      <Input
        id="kanban-new-board"
        value={newName}
        onChange={(e) => setNewName(e.target.value)}
        placeholder="New board: Homelab, Job hunt, Daily…"
        className="min-h-11 border-transparent bg-transparent px-1 text-[13px] shadow-none hover:border-border focus-visible:border-border dark:bg-transparent md:min-h-9"
      />
      <Button type="submit" disabled={createMutation.isPending} className="min-h-11 md:min-h-8">
        Create
      </Button>
    </form>
  );

  if (straightTo) return <Navigate to={`/dashboard/kanban/${straightTo}`} replace />;

  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2 md:px-6">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <SquareKanban className="h-5 w-5 text-muted-foreground" aria-hidden />
          <h1 className="text-base font-semibold tracking-tight md:text-lg">Boards</h1>
          {boards && <span className="font-mono text-xs tabular-nums text-muted-foreground">{boards.length}</span>}
        </div>
        <div className="flex gap-1">
          <Button
            asChild
            variant="ghost"
            className="h-11 gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground md:h-8"
          >
            <Link to="/dashboard/kanban/this-week" aria-label="This week">
              <CalendarDays className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">This week</span>
            </Link>
          </Button>
          <Button
            asChild
            variant="ghost"
            className="h-11 gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground md:h-8"
          >
            <Link to="/dashboard/kanban/calendar" aria-label="Calendar">
              <CalendarRange className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">Calendar</span>
            </Link>
          </Button>
          <Button
            asChild
            variant="ghost"
            className="h-11 gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground md:h-8"
          >
            <Link to="/dashboard/kanban/reminders" aria-label="Reminders">
              <BellRing className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">Reminders</span>
            </Link>
          </Button>
          <Button
            asChild
            variant="ghost"
            className="h-11 gap-1.5 px-2.5 text-xs text-muted-foreground hover:text-foreground md:h-8"
          >
            <Link to="/dashboard/settings#kanban" aria-label="Settings">
              <Settings className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">Settings</span>
            </Link>
          </Button>
        </div>
      </div>

      <OutboxCount
        items={queued}
        actions={{
          retry: (item) => void outbox.retry(item.key),
          discard: (item) => void outbox.discard(item.key),
        }}
      />
      {actionError && (
        <p role="alert" className="mx-4 mt-3 text-sm text-destructive md:mx-6">
          {actionError}
        </p>
      )}

      {boardsQuery.isLoading && !boards && (
        <div aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex h-12 items-center gap-3 border-b border-border px-4 md:px-6">
              <div className="h-6 w-6 animate-pulse rounded-md bg-muted" />
              <div className="h-4 w-40 animate-pulse rounded bg-muted" />
            </div>
          ))}
        </div>
      )}

      {boardsQuery.error && !boards && (
        <div className="px-4 py-6 md:px-6">
          <p className="text-sm text-destructive">Couldn't load boards.</p>
          <Button variant="outline" className="mt-2 min-h-11" onClick={() => boardsQuery.refetch()}>
            Retry
          </Button>
        </div>
      )}

      {isEmpty && (
        <div className="mx-4 mt-6 flex max-w-xl flex-col items-start gap-3 rounded-xl border border-border p-6 md:mx-6">
          <SquareKanban className="h-6 w-6 text-muted-foreground" aria-hidden />
          <p className="text-sm leading-relaxed text-muted-foreground">
            No boards yet. A board starts with Todo, Doing, and Done columns; run it continuously or week by week.
          </p>
          {createForm}
        </div>
      )}

      {boards && boards.length > 0 && (
        <>
          <div className="border-b border-border px-4 py-1.5 md:px-6">{createForm}</div>
          <div
            aria-hidden
            className={cn(
              columnsMd,
              "hidden border-b border-border px-4 py-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground md:grid md:px-6",
            )}
          >
            <span>Name</span>
            <span>Runs</span>
            <span>Progress</span>
            <span>Created</span>
            <span />
          </div>
          <ul>
            {boards.map((board) => (
              <li
                key={board.id}
                className={cn(
                  rowGrid,
                  "group min-h-14 gap-y-1 border-b border-border px-4 py-2 transition-colors hover:bg-muted/30 md:min-h-12 md:px-6 md:py-1",
                )}
              >
                {renamingId === board.id ? (
                  <span className="col-span-full flex gap-2 [grid-row:1/-1]">
                    <Input
                      value={renameName}
                      onChange={(e) => setRenameName(e.target.value)}
                      aria-label="Board name"
                      autoFocus
                      className="min-h-11 md:min-h-9"
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleRename(board.id);
                        if (e.key === "Escape") setRenamingId(null);
                      }}
                    />
                    <Button className="min-h-11 md:min-h-9" onClick={() => handleRename(board.id)}>
                      Save
                    </Button>
                    <Button variant="ghost" className="min-h-11 md:min-h-9" onClick={() => setRenamingId(null)}>
                      Cancel
                    </Button>
                  </span>
                ) : (
                  <>
                    <Link
                      to={`/dashboard/kanban/${board.id}`}
                      className="flex min-h-11 min-w-0 items-center gap-2.5 text-[13px] font-medium [grid-area:name] hover:underline md:min-h-9"
                    >
                      <BoardMark name={board.name} />
                      <span className="truncate">{board.name}</span>
                      {board.id === defaultId && (
                        <span
                          className="inline-flex h-5 shrink-0 items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-primary motion-safe:animate-in motion-safe:fade-in-0 motion-safe:zoom-in-90"
                          title={defaultBoardHint}
                        >
                          <Star className="h-2.5 w-2.5 fill-current" aria-hidden />
                          Default
                        </span>
                      )}
                    </Link>
                    <span className="flex items-center gap-3 pl-[34px] [grid-area:meta] md:contents">
                      <span className="md:[grid-area:runs]">
                        <CadenceChip board={board} />
                      </span>
                      <span className="md:[grid-area:progress]">
                        <BoardProgress board={board} />
                      </span>
                    </span>
                    <span
                      className="hidden truncate whitespace-nowrap font-mono text-[10px] uppercase tabular-nums tracking-[0.18em] text-muted-foreground md:block md:[grid-area:created]"
                      title={new Date(board.created_at).toLocaleString()}
                    >
                      {timeAgo(board.created_at, now)}
                    </span>
                    <span className="flex justify-end gap-0.5 [grid-area:actions] md:opacity-0 md:transition-opacity md:group-focus-within:opacity-100 md:group-hover:opacity-100">
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-11 w-11 text-muted-foreground hover:text-foreground md:h-8 md:w-8"
                        aria-label={
                          board.id === defaultId ? `Remove ${board.name} as default` : `Set ${board.name} as default`
                        }
                        title={lone ? "The only board is the default" : undefined}
                        disabled={defaultMutation.isPending || lone}
                        onClick={() => defaultMutation.mutate({ id: board.id, on: board.id !== defaultId })}
                      >
                        <Star
                          className={cn("h-4 w-4", board.id === defaultId && "fill-primary text-primary")}
                          aria-hidden
                        />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-11 w-11 text-muted-foreground hover:text-foreground md:h-8 md:w-8"
                        aria-label={`Rename ${board.name}`}
                        onClick={() => startRename(board)}
                      >
                        <Pencil className="h-4 w-4" aria-hidden />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-11 w-11 text-muted-foreground hover:text-destructive md:h-8 md:w-8"
                        aria-label={`Delete ${board.name}`}
                        onClick={() => setDeleting(board)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden />
                      </Button>
                    </span>
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete board</AlertDialogTitle>
            <AlertDialogDescription>
              Delete “{deleting?.name}” and everything on it permanently? This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <HoldToConfirm
              onConfirm={() => deleting && deleteMutation.mutate(deleting.id)}
              pending={deleteMutation.isPending}
            >
              Hold to delete
            </HoldToConfirm>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function CadenceChip({ board }: { board: KanbanBoard }) {
  const weekly = board.cadence === "weekly";
  return (
    <span
      className={cn(
        "inline-flex h-5 w-fit items-center gap-1 rounded-full border px-2 text-[11px] leading-none",
        weekly ? "border-primary/40 text-foreground" : "border-border text-muted-foreground",
      )}
    >
      {weekly && <CalendarDays className="h-3 w-3" aria-hidden />}
      {weekly ? "Weekly" : "Continuous"}
    </span>
  );
}

// BoardProgress is how far along a board's unarchived cards are: this
// week's on a weekly board.
function BoardProgress({ board }: { board: KanbanBoard }) {
  const p = board.progress;
  if (!p) return <span className="text-xs text-muted-foreground">—</span>;
  const total = p.todo + p.in_progress + p.done;
  const what = board.cadence === "weekly" ? "this week" : "open";
  return (
    <span
      className="flex items-center gap-2"
      title={`${p.done} done, ${p.in_progress} in progress, ${p.todo} to do ${what}`}
    >
      <ProgressBar done={p.done} inProgress={p.in_progress} total={total} className="w-20 md:w-24" />
      <span className="whitespace-nowrap font-mono text-[10px] tabular-nums text-muted-foreground">
        {total === 0 ? "No cards" : `${p.done}/${total}`}
      </span>
    </span>
  );
}
