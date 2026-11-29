import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { fetchKanbanBoard, fetchKanbanBoards, KanbanRequestError, type FeedNote } from "@/lib/kanban";
import { useOutbox } from "@/contexts/outbox-context";
import { useKanbanQueue } from "@/pages/dashboard/kanban/use-kanban-queue";
import { withQueuedBoard, withQueuedBoards } from "@/pages/dashboard/kanban/kanban-outbox";
import type { Expense, Income } from "@/types/api";
import { postBudgetNote } from "@/lib/feed";
import { syncBudgetNotes, syncRecordOf } from "@/lib/budget-sync";
import { entryOf, type Entry } from "@/lib/ledger";
import { EntryDetails } from "@/components/budget/ledger/entry-details";
import { EntrySheet, type SheetTarget } from "@/components/budget/ledger/entry-sheet";
import { columnOption } from "@/lib/kanban-columns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// What the card dialog captures: a new card titled from text, linked to note.
export type CardDialogState = { text: string; note: FeedNote };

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
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>New card</DialogTitle>
          <DialogDescription>Added to a board, with a note in the Feed that shows it.</DialogDescription>
        </DialogHeader>
        {state && <CardForm key={state.note} state={state} onCancel={onClose} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}

function CardForm({ state, onCancel, onSaved }: { state: CardDialogState; onCancel: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(state.text);
  const [chosenBoard, setBoardId] = useState("");
  const [chosenColumn, setColumnId] = useState("");
  const [missingTitle, setMissingTitle] = useState(false);

  const outbox = useOutbox();
  const boardsQuery = useQuery({ queryKey: ["kanban", "boards"], queryFn: fetchKanbanBoards });
  // A board or column made offline is here to pick, and its card queues
  // after it (coregateway#97).
  const boards = withQueuedBoards(boardsQuery.data, outbox.items) ?? [];
  const boardId = chosenBoard || boards[0]?.id || "";
  const boardQuery = useQuery({
    queryKey: ["kanban", "board", boardId],
    queryFn: () => fetchKanbanBoard(boardId),
    enabled: boardId !== "",
  });
  const board = withQueuedBoard(boardQuery.data, outbox.items, boardId);
  const columns = board?.columns ?? [];
  const columnId = columns.some((c) => c.id === chosenColumn) ? chosenColumn : (columns[0]?.id ?? "");
  const queue = useKanbanQueue(boardId, columns);

  const mutation = useMutation({
    mutationFn: () => queue.createCard(columnId, title.trim(), state.note),
    onSuccess: onSaved,
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mutation.isPending) return;
    if (!title.trim()) {
      setMissingTitle(true);
      return;
    }
    setMissingTitle(false);
    mutation.mutate();
  };

  if (boardsQuery.isSuccess && boards.length === 0) {
    return (
      <div className="grid gap-3">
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

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="feed-card-title">Title</Label>
        <Input
          id="feed-card-title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-invalid={missingTitle || undefined}
          className="min-h-11"
          autoFocus
        />
        {missingTitle && <p className="text-sm text-destructive">Give the card a title first.</p>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="feed-card-board">Board</Label>
          <Select value={boardId} onValueChange={setBoardId} disabled={boards.length === 0}>
            <SelectTrigger id="feed-card-board" className="min-h-11">
              <SelectValue placeholder="Loading boards…" />
            </SelectTrigger>
            <SelectContent>
              {boards.map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  {b.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="feed-card-column">Column</Label>
          <Select value={columnId} onValueChange={setColumnId} disabled={columns.length === 0}>
            <SelectTrigger id="feed-card-column" className="min-h-11">
              <SelectValue placeholder="Loading columns…" />
            </SelectTrigger>
            <SelectContent>
              {columns.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {columnOption(c)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      {(boardsQuery.error || boardQuery.error) && (
        <p className="text-sm text-destructive">Couldn't load your boards. Close this and try again.</p>
      )}
      {mutation.error && (
        <p className="text-sm text-destructive">
          {mutation.error instanceof KanbanRequestError && mutation.error.detail
            ? mutation.error.detail
            : "Couldn't add this card."}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" className="min-h-11" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" className="min-h-11" disabled={mutation.isPending || !columnId}>
          Save
        </Button>
      </div>
    </form>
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
