import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { MessageSquareText, Plus, Star } from "lucide-react";
import { fetchKanbanBoard, fetchKanbanBoards, fetchKanbanLabels, type FeedNote } from "@/lib/kanban";
import { useOutbox } from "@/contexts/outbox-context";
import { withQueuedBoard, withQueuedBoards, withQueuedLabels } from "@/pages/dashboard/kanban/kanban-outbox";
import { BoardMark } from "@/pages/dashboard/kanban/kanban-ui";
import { defaultBoardOf } from "@/pages/dashboard/kanban/board-logic";
import { NewCardForm } from "@/pages/dashboard/kanban/new-card";
import type { Expense, Income } from "@/types/api";
import { postBudgetNote } from "@/lib/feed";
import { syncBudgetNotes, syncRecordOf } from "@/lib/budget-sync";
import { entryOf, type Entry } from "@/lib/ledger";
import { EntryDetails } from "@/components/budget/ledger/entry-details";
import { EntrySheet, type SheetTarget } from "@/components/budget/ledger/entry-sheet";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// What the card dialog captures: a new card titled from text, linked to note.
export type CardDialogState = { text: string; note: FeedNote };

// The board the Feed's New card used last on this device, picked when the
// owner has no default board.
const lastBoardKey = "kanban-feed-board";
const readLastBoard = () => {
  try {
    return localStorage.getItem(lastBoardKey) ?? "";
  } catch {
    return "";
  }
};

// CardDialog is the board's New card composer, opened from the Feed: the
// same title, description and chips, with the board as the first chip
// (the owner's default board, else the last one used here, else the
// first), and the card linked to a note in the Feed.
export function CardDialog({
  state,
  onClose,
  onSaved,
}: {
  state: CardDialogState | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Dialog open={state !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="top-[12dvh] max-h-[85dvh] translate-y-0 gap-0 overflow-y-auto p-0 sm:max-w-2xl">
        <DialogDescription className="sr-only">
          Added to a board, with a note in the Feed that shows it.
        </DialogDescription>
        {state && <FeedCardComposer key={state.note} state={state} onCancel={onClose} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}

// FeedCardComposer picks the board, loads its columns and labels, and hands
// them to the board's composer with the note to link the card to.
function FeedCardComposer({
  state,
  onCancel,
  onSaved,
}: {
  state: CardDialogState;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [chosenBoard, setBoardId] = useState("");
  const outbox = useOutbox();
  const boardsQuery = useQuery({ queryKey: ["kanban", "boards"], queryFn: fetchKanbanBoards });
  // A board or column made offline is here to pick, and its card queues
  // after it (coregateway#97).
  const boards = withQueuedBoards(boardsQuery.data, outbox.items) ?? [];
  const has = (id: string) => boards.some((b) => b.id === id);
  const last = readLastBoard();
  const boardId =
    (has(chosenBoard) && chosenBoard) ||
    defaultBoardOf(boards)?.id ||
    (has(last) && last) ||
    boards[0]?.id ||
    "";
  const board = boards.find((b) => b.id === boardId);
  const boardQuery = useQuery({
    queryKey: ["kanban", "board", boardId],
    queryFn: () => fetchKanbanBoard(boardId),
    enabled: boardId !== "",
  });
  const labelsQuery = useQuery({
    queryKey: ["kanban", "board", boardId, "labels"],
    queryFn: () => fetchKanbanLabels(boardId),
    enabled: boardId !== "",
  });
  const columns = withQueuedBoard(boardQuery.data, outbox.items, boardId)?.columns ?? [];
  const labels = withQueuedLabels(labelsQuery.data, outbox.items, boardId) ?? [];

  if (boardsQuery.isSuccess && boards.length === 0) {
    return (
      <div className="grid gap-3 p-5">
        <DialogTitle className="text-base font-semibold">New card</DialogTitle>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Cards live on a board, and you have none yet. Make a board first, then capture the card here.
        </p>
        <Button asChild variant="outline" className="min-h-11 justify-self-start">
          <Link to="/dashboard/kanban">
            <Plus className="h-4 w-4" aria-hidden />
            Make a board
          </Link>
        </Button>
      </div>
    );
  }

  const boardPicker = (
    <>
      <Label htmlFor="feed-card-board" className="sr-only">
        Board
      </Label>
      <Select value={boardId} onValueChange={setBoardId} disabled={boards.length === 0}>
        <SelectTrigger id="feed-card-board" className="h-11 w-auto max-w-56 gap-2 rounded-full px-2 text-xs md:h-8">
          <SelectValue placeholder="Loading boards…" />
        </SelectTrigger>
        <SelectContent>
          {boards.map((b) => (
            <SelectItem key={b.id} value={b.id}>
              <span className="flex min-w-0 items-center gap-2">
                <BoardMark name={b.name} className="h-5 w-5 text-[10px]" />
                <span className="truncate">{b.name}</span>
                {b.id === defaultBoardOf(boards)?.id && <Star className="h-3 w-3 shrink-0 fill-primary text-primary" aria-label="default" />}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );

  return (
    <>
      <NewCardForm
        boardId={boardId}
        boardName={board?.name}
        columns={columns}
        labels={labels}
        initialTitle={state.text}
        note={state.note}
        boardPicker={boardPicker}
        allowMore={false}
        footnote={
          <span className="inline-flex items-center gap-1.5">
            <MessageSquareText className="h-3.5 w-3.5" aria-hidden />
            Shows in the Feed
          </span>
        }
        onCancel={onCancel}
        onCreated={(_, keepOpen) => {
          try {
            localStorage.setItem(lastBoardKey, boardId);
          } catch {
            // A private window may refuse storage; nothing else depends on it.
          }
          // keepOpen: the card was made but its details didn't save; the
          // composer says so and stays for the owner to read.
          if (!keepOpen) onSaved();
        }}
      />
      {(boardsQuery.error || boardQuery.error) && (
        <p className="px-5 pb-3 text-sm text-destructive">Couldn't load your boards. Close this and try again.</p>
      )}
    </>
  );
}

// What the budget dialog is doing: capturing a new expense or income from
// the Feed (its description pre-filled with text), editing a linked one,
// or reading one still in the Outbox queue (coregateway#102): its details
// wait until it has synced; editing it waits for #96.
export type BudgetDialogState =
  | { mode: "new"; text: string }
  | { mode: "edit"; kind: "expense"; record: Expense }
  | { mode: "edit"; kind: "income"; record: Income }
  | { mode: "waiting"; kind: "expense"; record: Expense; queued: NonNullable<Entry["queued"]> }
  | { mode: "waiting"; kind: "income"; record: Income; queued: NonNullable<Entry["queued"]> };

// BudgetDialog opens the Budget pages' entry sheet. A new record is
// created in corefinance first, then its note in coreban, both through the
// Outbox queue (ADR-0009). Without the queue (a demo guest) the note is
// posted here; if it fails, the record stays and onSaved gets a warning.
export function BudgetDialog({
  state,
  onClose,
  onSaved,
  onEdit,
}: {
  state: BudgetDialogState | null;
  onClose: () => void;
  // noteId is the Feed note a new record got, for the Feed to show it landing.
  onSaved: (warning?: string, noteId?: string) => void;
  // onEdit opens a queued record in its sheet, under the same id.
  onEdit: (kind: "expense" | "income", record: Expense | Income) => void;
}) {
  if (state?.mode === "waiting") {
    return (
      <EntryDetails
        entry={{ ...entryOf(state.kind, state.record), queued: state.queued }}
        tags={[]}
        onClose={onClose}
        onEdit={() => onEdit(state.kind, state.record)}
        onOpenRule={() => {}}
      />
    );
  }
  const target: SheetTarget | null =
    state === null ? null : state.mode === "new" ? { mode: "new" } : { mode: "edit", entry: entryOf(state.kind, state.record) };

  return (
    <EntrySheet
      kind={state?.mode === "edit" ? state.kind : "expense"}
      target={target}
      onClose={onClose}
      feed={{
        prefill: state?.mode === "new" ? state.text : undefined,
        onSaved: async (record, kind, created, noteId) => {
          if (!created) return onSaved();
          // Queued: its note follows the record once corefinance has it.
          if (noteId) return onSaved(undefined, noteId);
          try {
            const note = await postBudgetNote(kind, record.id);
            // The note is posted at now; a record with its own time has
            // the sync move the note there (coreban#30). If that fails,
            // the Feed's next sync does it.
            await syncBudgetNotes([syncRecordOf(kind, record)]).catch(() => {});
            onSaved(undefined, note.id);
          } catch (err) {
            onSaved(`The ${kind} was saved, but its note wasn't added to the Feed: ${err instanceof Error ? err.message : err}`);
          }
        },
      }}
    />
  );
}
