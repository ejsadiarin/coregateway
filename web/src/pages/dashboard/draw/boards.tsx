import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Clock, MoreHorizontal, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { useOutbox } from "@/contexts/outbox-context";
import { useAuth } from "@/contexts/auth-context";
import { primary } from "@/lib/outbox";
import { nextSeq } from "@/lib/outbox-notes";
import { boardCopy, boardCreateItem, boardDeleteItem, boardKey, boardOf, boardTitleItem, newBoard, withQueuedBoards } from "@/lib/outbox-boards";
import { OutboxCount } from "@/pages/dashboard/feed/outbox-list";
import { fetchBoards, createBoard, renameBoard, deleteBoard } from "@/lib/draw";
import type { Board, BoardSummary } from "@/types/draw";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { listBoards, shortAgo, type BoardSort } from "@/pages/dashboard/draw/board-list";
import { BoardPreview } from "@/pages/dashboard/draw/board-preview";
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
import { newId } from "@/lib/new-id";

const UNTITLED = "Untitled board";
const SORT_KEY = "coredraw:boards-sort";

function readSort(): BoardSort {
  try {
    return localStorage.getItem(SORT_KEY) === "title" ? "title" : "edited";
  } catch {
    return "edited";
  }
}

export default function BoardsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [newTitle, setNewTitle] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [deleting, setDeleting] = useState<BoardSummary | null>(null);
  const [actionError, setActionError] = useState("");
  // Search and sort (#113), over the boards on this device, queued ones too.
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<BoardSort>(readSort);
  const pickSort = (next: BoardSort) => {
    setSort(next);
    try {
      localStorage.setItem(SORT_KEY, next);
    } catch {
      // Storage blocked: kept for this visit.
    }
  };

  const boardsQuery = useQuery({ queryKey: ["boards"], queryFn: fetchBoards });
  // Creates, renames and saves go through the Outbox queue (ADR-0009):
  // a board made here lists and opens at once, before coredraw has it.
  const outbox = useOutbox();
  const { user } = useAuth();
  const queuedBoards = useMemo(
    () =>
      primary(outbox.items).filter(
        (i) =>
          i.kind === "board" ||
          i.kind === "board-title" ||
          i.kind === "board-save" ||
          i.kind === "board-delete",
      ),
    [outbox.items],
  );
  const creating = useMemo(
    () => new Set(outbox.items.filter((i) => i.kind === "board").map((i) => i.id)),
    [outbox.items],
  );
  const boards = useMemo(
    () =>
      boardsQuery.data || creating.size > 0 ? withQueuedBoards(boardsQuery.data ?? [], outbox.items) : undefined,
    [boardsQuery.data, outbox.items, creating.size],
  );

  const shown = useMemo(
    () => (boards && boards.length > 0 ? listBoards(boards, { query, sort }) : undefined),
    [boards, query, sort],
  );
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["boards"] });

  const fail = (fallback: string) => (err: unknown) =>
    setActionError(err instanceof Error ? err.message : fallback);

  const createMutation = useMutation({
    mutationFn: ({ title }: { title: string; nameIt: boolean }) => createBoard(title),
    onSuccess: (board, { nameIt }) => {
      refresh();
      navigate(`/dashboard/draw/${board.id}`, { state: { nameIt } });
    },
    onError: fail("Couldn't create this board"),
  });

  const renameMutation = useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) => renameBoard(id, title),
    onSuccess: () => {
      setRenamingId(null);
      refresh();
    },
    onError: fail("Couldn't rename this board"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteBoard(id),
    onSuccess: () => {
      setDeleting(null);
      refresh();
    },
    onError: (err) => {
      setDeleting(null);
      fail("Couldn't delete this board")(err);
    },
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    // No title needed: it opens as Untitled board, ready to name (#111).
    const typed = newTitle.trim();
    const title = typed || UNTITLED;
    const nameIt = !typed;
    if (createMutation.isPending) return;
    setActionError("");
    if (!outbox.enabled || !user) {
      createMutation.mutate({ title, nameIt });
      return;
    }
    const id = newId();
    const now = new Date();
    // It opens from here until coredraw has it.
    queryClient.setQueryData<Board>(boardKey(id), newBoard(id, title, now));
    try {
      await outbox.enqueue(boardCreateItem({ account: user.id, id, title, now, seq: nextSeq() }));
    } catch {
      setActionError("Couldn't keep this board on the device: storage is full or blocked.");
      return;
    }
    setNewTitle("");
    navigate(`/dashboard/draw/${id}`, { state: { nameIt } });
  };

  const startRename = (board: BoardSummary) => {
    setActionError("");
    setRenamingId(board.id);
    setRenameTitle(board.title);
  };

  const handleRename = (id: string) => {
    const title = renameTitle.trim();
    if (renameMutation.isPending) return;
    if (!title) {
      setActionError("Give the board a title first.");
      return;
    }
    setActionError("");
    if (!outbox.enabled || !user) {
      renameMutation.mutate({ id, title });
      return;
    }
    const item = boardTitleItem({ account: user.id, id, title, now: new Date(), seq: nextSeq(), queued: creating });
    queryClient.setQueryData<Board>(boardKey(id), (b) => b && { ...b, title });
    outbox.enqueue(item).then(
      () => setRenamingId(null),
      () => setActionError("Couldn't keep this title on the device: storage is full or blocked."),
    );
  };

  // A board still waiting to be created goes with what waits for it; one
  // coredraw has is deleted through the queue, dropping a save or title
  // still queued behind it (coregateway#104).
  const remove = (id: string) => {
    const create = outbox.items.find((i) => i.kind === "board" && i.id === id);
    if (create) {
      setDeleting(null);
      void outbox.discard(create.key);
      return;
    }
    if (!outbox.enabled || !user) {
      deleteMutation.mutate(id);
      return;
    }
    const title = deleting?.title ?? "";
    const behind = outbox.items.filter(
      (i) => boardOf(i) === id && (i.kind === "board-title" || i.kind === "board-save"),
    );
    void (async () => {
      for (const i of behind) await outbox.discard(i.key);
      await outbox.enqueue(
        boardDeleteItem({ account: user.id, id, title, now: new Date(), seq: nextSeq() }),
      );
      setDeleting(null);
      queryClient.setQueryData<BoardSummary[]>(["boards"], (d) => d?.filter((b) => b.id !== id));
      queryClient.removeQueries({ queryKey: boardKey(id) });
    })().catch(
      () => setActionError("Couldn't keep this delete on the device: storage is full or blocked."),
    );
  };

  const saveCopy = (item: (typeof queuedBoards)[number]) => {
    const { name, blob } = boardCopy(item);
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 10_000);
  };

  return (
    <div className="mx-auto max-w-3xl p-6">
      <h1 className="text-xl font-semibold">Boards</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Diagrams live here. Open one to draw — everything autosaves.
      </p>

      <form onSubmit={handleCreate} className="mt-4 flex gap-2">
        <Input
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Name it, or start untitled"
          aria-label="New board title"
        />
        <Button type="submit" disabled={createMutation.isPending}>
          <Plus className="h-4 w-4" />
          New board
        </Button>
      </form>

      {actionError && <p className="mt-3 text-sm text-destructive">{actionError}</p>}

      {queuedBoards.length > 0 && (
        <div className="mt-3">
          <OutboxCount
            items={queuedBoards}
            actions={{
              retry: (i) => void outbox.retry(i.key),
              discard: (i) => void outbox.discard(i.key),
              copy: saveCopy,
            }}
          />
        </div>
      )}

      {boardsQuery.isLoading && !boards && <p className="mt-6 text-sm text-muted-foreground">Loading boards...</p>}

      {boardsQuery.error && !boards && (
        <div className="mt-6">
          <p className="text-sm text-destructive">Couldn't load boards.</p>
          <Button variant="outline" className="mt-2" onClick={() => boardsQuery.refetch()}>
            Retry
          </Button>
        </div>
      )}

      {boards && boards.length === 0 && (
        <p className="mt-6 text-sm text-muted-foreground">
          No boards yet. Start one above.
        </p>
      )}

      {boards && boards.length > 0 && (
        <div className="mt-4 flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setQuery("");
              }}
              aria-label="Search boards"
              placeholder="Search boards"
              className="h-10 pl-9"
            />
          </div>
          <div role="group" aria-label="Sort boards" className="flex shrink-0 rounded-full border border-foreground/[0.08] bg-popover p-[3px]">
            {(
              [
                ["edited", "Recent"],
                ["title", "A–Z"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={sort === value}
                title={value === "edited" ? "Last edited first" : "By title"}
                onClick={() => pickSort(value)}
                className={cn(
                  "min-h-8 rounded-full px-3 text-[13px] transition-colors",
                  sort === value ? "bg-foreground font-semibold text-background" : "font-medium text-foreground/70 hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      {shown && shown.length === 0 && (
        <p className="mt-6 text-sm text-muted-foreground">
          No boards match “{query.trim()}”.{" "}
          <button type="button" className="font-medium text-foreground underline-offset-2 hover:underline" onClick={() => setQuery("")}>
            Clear search
          </button>
        </p>
      )}
      {shown && shown.length > 0 && (
        <ul className="mt-3 grid gap-2" aria-label="Boards">
          {shown.map((board) => {
            const waiting = outbox.items.some(
              (i) => boardOf(i) === board.id && (i.kind === "board" || i.kind === "board-title"),
            );
            return (
              <li
                key={board.id}
                className="group relative flex min-h-16 items-center gap-3 rounded-xl border border-border bg-card py-2.5 pl-2.5 pr-2 transition-colors hover:border-foreground/20 hover:bg-accent/40"
              >
                <BoardPreview id={board.id} revision={board.preview_revision} />
                {renamingId === board.id ? (
                  <form
                    className="flex min-w-0 flex-1 items-center gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleRename(board.id);
                    }}
                  >
                    <Input
                      value={renameTitle}
                      onChange={(e) => setRenameTitle(e.target.value)}
                      aria-label="Board title"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setRenamingId(null);
                      }}
                      className="h-10 min-w-0 flex-1"
                    />
                    <Button type="submit" size="sm" className="min-h-10">
                      Save
                    </Button>
                    <Button type="button" size="sm" variant="ghost" className="min-h-10" onClick={() => setRenamingId(null)}>
                      Cancel
                    </Button>
                  </form>
                ) : (
                  <>
                    <div className="min-w-0 flex-1">
                      {/* The whole card opens the board; the menu sits above it. */}
                      <Link
                        to={`/dashboard/draw/${board.id}`}
                        className="line-clamp-2 break-words font-medium after:absolute after:inset-0 after:rounded-xl after:content-[''] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
                      >
                        {board.title}
                      </Link>
                      <p className="mt-0.5 flex items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground">
                        {waiting && <Clock role="img" aria-label="Waiting to send" className="h-3.5 w-3.5" />}
                        <time dateTime={board.updated_at} title={new Date(board.updated_at).toLocaleString()}>
                          {shortAgo(new Date(board.updated_at))}
                        </time>
                      </p>
                    </div>
                    {/* Not modal: Delete opens a dialog as the menu closes, and a
                        modal menu can leave the page unclickable behind it. */}
                    <DropdownMenu modal={false}>
                      <DropdownMenuTrigger asChild>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`Actions for ${board.title}`}
                          className="relative z-10 h-11 w-11 shrink-0 text-muted-foreground"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-40">
                        <DropdownMenuItem className="h-10 gap-2" onSelect={() => startRename(board)}>
                          <Pencil className="h-4 w-4" /> Rename
                        </DropdownMenuItem>
                        <DropdownMenuItem className="h-10 gap-2 text-destructive" onSelect={() => setDeleting(board)}>
                          <Trash2 className="h-4 w-4" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete board</AlertDialogTitle>
            <AlertDialogDescription>
              Delete “{deleting?.title}” permanently? The canvas and its doc are removed for
              every device. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <HoldToConfirm
              onConfirm={() => deleting && remove(deleting.id)}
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
