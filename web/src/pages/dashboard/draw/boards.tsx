import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Clock, Pencil, Plus, Trash2 } from "lucide-react";
import { useOutbox } from "@/contexts/outbox-context";
import { useAuth } from "@/contexts/auth-context";
import { primary } from "@/lib/outbox";
import { nextSeq } from "@/lib/outbox-notes";
import { boardCopy, boardCreateItem, boardDeleteItem, boardKey, boardOf, boardTitleItem, newBoard, withQueuedBoards } from "@/lib/outbox-boards";
import { OutboxCount } from "@/pages/dashboard/feed/outbox-list";
import { formatDistanceToNow } from "date-fns";
import { fetchBoards, createBoard, renameBoard, deleteBoard } from "@/lib/draw";
import type { Board, BoardSummary } from "@/types/draw";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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

export default function BoardsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [newTitle, setNewTitle] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameTitle, setRenameTitle] = useState("");
  const [deleting, setDeleting] = useState<BoardSummary | null>(null);
  const [actionError, setActionError] = useState("");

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
        <Table className="mt-4">
          <TableHeader>
            <TableRow>
              <TableHead>Title</TableHead>
              <TableHead>Updated</TableHead>
              <TableHead className="w-24 text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {boards.map((board) => (
              <TableRow key={board.id}>
                <TableCell>
                  {renamingId === board.id ? (
                    <span className="flex gap-2">
                      <Input
                        value={renameTitle}
                        onChange={(e) => setRenameTitle(e.target.value)}
                        aria-label="Board title"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleRename(board.id);
                          if (e.key === "Escape") setRenamingId(null);
                        }}
                      />
                      <Button size="sm" onClick={() => handleRename(board.id)}>
                        Save
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setRenamingId(null)}>
                        Cancel
                      </Button>
                    </span>
                  ) : (
                    <span className="flex items-center gap-1.5">
                      <Link to={`/dashboard/draw/${board.id}`} className="font-medium hover:underline">
                        {board.title}
                      </Link>
                      {outbox.items.some((i) => boardOf(i) === board.id && (i.kind === "board" || i.kind === "board-title")) && (
                        <Clock role="img" aria-label="Waiting to send" className="h-3.5 w-3.5 text-muted-foreground" />
                      )}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {formatDistanceToNow(new Date(board.updated_at), { addSuffix: true })}
                </TableCell>
                <TableCell className="text-right">
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Rename ${board.title}`}
                    onClick={() => startRename(board)}
                  >
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Delete ${board.title}`}
                    onClick={() => setDeleting(board)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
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
