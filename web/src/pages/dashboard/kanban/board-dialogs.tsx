import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArchiveRestore,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { HoldToConfirm } from "@/components/ui/hold-to-confirm";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useOutbox } from "@/contexts/outbox-context";
import { fetchKanbanArchivedCards, kanbanErrorText as errorText } from "@/lib/kanban";
import { statusLabel } from "@/lib/kanban-columns";
import { cn } from "@/lib/utils";
import type {
  KanbanCard,
  KanbanColumn,
  KanbanColumnEdit,
  KanbanLabel,
  KanbanLabelColor,
  KanbanStatus,
} from "@/types/kanban";
import { autoLabelColor, swatchColor } from "./board-logic";
import { withQueuedArchived } from "./kanban-outbox";
import { LabelDot, StatusIcon } from "./kanban-ui";
import { useKanbanQueue } from "./use-kanban-queue";

// A board's management dialogs: archived cards, labels, and its columns.

const statuses = Object.keys(statusLabel) as KanbanStatus[];

export function ConfirmDeleteCard({
  card,
  pending,
  onCancel,
  onConfirm,
}: {
  card: KanbanCard | null;
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={card !== null} onOpenChange={(open) => !open && onCancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this card?</AlertDialogTitle>
          <AlertDialogDescription>
            "{card?.title}" is removed for good. To hide it but keep it, archive it instead.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11">Cancel</AlertDialogCancel>
          <HoldToConfirm onConfirm={onConfirm} pending={pending}>
            Hold to delete
          </HoldToConfirm>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// ArchivedDialog lists the board's archived cards to restore or delete.
export function ArchivedDialog({
  boardId,
  open,
  columns,
  onClose,
  onChanged,
}: {
  boardId: string;
  open: boolean;
  columns: KanbanColumn[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const outbox = useOutbox();
  const queue = useKanbanQueue(boardId, columns);
  const archivedKey = ["kanban", "board", boardId, "archived"];
  const [deleting, setDeleting] = useState<KanbanCard | null>(null);
  const [error, setError] = useState("");
  const archivedQuery = useQuery({
    queryKey: archivedKey,
    queryFn: () => fetchKanbanArchivedCards(boardId),
    enabled: open,
  });
  const cards = withQueuedArchived(archivedQuery.data, outbox.items, boardId);
  const changed = () => {
    queryClient.invalidateQueries({ queryKey: archivedKey });
    onChanged();
  };
  const restoreMutation = useMutation({
    mutationFn: (card: KanbanCard) => queue.editCard(card, { archived: false }),
    onMutate: () => setError(""),
    onSuccess: changed,
    onError: (err) => setError(errorText(err, "Couldn't restore this card")),
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => queue.deleteCard(id),
    onMutate: () => setError(""),
    onSuccess: changed,
    onError: (err) => setError(errorText(err, "Couldn't delete this card")),
    onSettled: () => setDeleting(null),
  });
  const columnName = (id: string) => columns.find((c) => c.id === id)?.name ?? "";

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Archived cards</DialogTitle>
          <DialogDescription>
            Hidden from the board but kept. Restoring puts a card at the bottom of its column.
          </DialogDescription>
        </DialogHeader>
        {archivedQuery.isLoading && <div className="h-14 animate-pulse rounded bg-muted" aria-busy="true" />}
        {archivedQuery.error && !cards && <p className="text-sm text-destructive">Couldn't load archived cards.</p>}
        {cards && cards.length === 0 && (
          <p className="text-sm leading-relaxed text-muted-foreground">
            Nothing archived. Archive a card from its editor.
          </p>
        )}
        {cards && cards.length > 0 && (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {cards.map((k) => (
              <li key={k.id} className="flex items-center gap-3 py-1.5 pl-3 pr-1.5">
                <StatusIcon status={k.status} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium">{k.title}</p>
                  <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                    {columnName(k.column_id)} · {statusLabel[k.status]}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  className="min-h-11 md:min-h-8"
                  disabled={restoreMutation.isPending}
                  onClick={() => restoreMutation.mutate(k)}
                >
                  <ArchiveRestore className="h-4 w-4" aria-hidden />
                  Restore
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-11 w-11 text-muted-foreground hover:text-destructive md:h-8 md:w-8"
                  aria-label={`Delete ${k.title}`}
                  onClick={() => setDeleting(k)}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </DialogContent>
      <ConfirmDeleteCard
        card={deleting}
        pending={deleteMutation.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && deleteMutation.mutate(deleting.id)}
      />
    </Dialog>
  );
}

// ColumnMenu holds a column's actions. Refusals (a column still holding
// cards, a board's last column of a status) come back from coreban.
export function ColumnMenu({
  column,
  index,
  count,
  onEdit,
  onMove,
  onDelete,
  vertical = false,
}: {
  column: KanbanColumn;
  index: number;
  count: number;
  // In the List view columns stack, so they move up and down.
  vertical?: boolean;
  onEdit: () => void;
  onMove: (index: number) => void;
  onDelete: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-11 w-11 text-muted-foreground hover:text-foreground md:h-7 md:w-7"
          aria-label={`${column.name} column actions`}
        >
          <MoreHorizontal className="h-4 w-4" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem className="min-h-11 gap-2 md:min-h-8" onSelect={onEdit}>
          <Pencil className="h-4 w-4" aria-hidden />
          Edit column
        </DropdownMenuItem>
        <DropdownMenuItem
          className="min-h-11 gap-2 md:min-h-8"
          disabled={index === 0}
          onSelect={() => onMove(index - 1)}
        >
          {vertical ? <ArrowUp className="h-4 w-4" aria-hidden /> : <ArrowLeft className="h-4 w-4" aria-hidden />}
          {vertical ? "Move up" : "Move left"}
        </DropdownMenuItem>
        <DropdownMenuItem
          className="min-h-11 gap-2 md:min-h-8"
          disabled={index === count - 1}
          onSelect={() => onMove(index + 1)}
        >
          {vertical ? <ArrowDown className="h-4 w-4" aria-hidden /> : <ArrowRight className="h-4 w-4" aria-hidden />}
          {vertical ? "Move down" : "Move right"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="min-h-11 gap-2 text-destructive focus:text-destructive md:min-h-8"
          onSelect={onDelete}
        >
          <Trash2 className="h-4 w-4" aria-hidden />
          Delete column
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ColumnDialog adds a column ("new") or renames one and changes its status.
export function ColumnDialog({
  boardId,
  columns,
  column,
  onClose,
  onSaved,
}: {
  boardId: string;
  columns: KanbanColumn[];
  column: KanbanColumn | "new" | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const existing = column === "new" ? null : column;
  const queue = useKanbanQueue(boardId, columns);
  const [name, setName] = useState(existing?.name ?? "");
  const [status, setStatus] = useState<KanbanStatus>(existing?.status ?? "in_progress");
  const [nameError, setNameError] = useState("");
  const [error, setError] = useState("");

  const saveMutation = useMutation({
    mutationFn: (edit: KanbanColumnEdit) =>
      existing ? queue.editColumn(existing, edit) : queue.addColumn({ name: edit.name!, status: edit.status! }),
    onSuccess: () => {
      onSaved();
      onClose();
    },
    onError: (err) => setError(errorText(err, "Couldn't save this column")),
  });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (saveMutation.isPending) return;
    const n = name.trim();
    setNameError(n ? "" : "A column needs a name.");
    if (!n) return;
    // Adding sends both; editing sends only what changed.
    const edit: KanbanColumnEdit = {};
    if (n !== existing?.name) edit.name = n;
    if (status !== existing?.status) edit.status = status;
    if (Object.keys(edit).length === 0) {
      onClose();
      return;
    }
    setError("");
    saveMutation.mutate(edit);
  };

  return (
    <Dialog open={column !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSave} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>{existing ? "Edit column" : "Add column"}</DialogTitle>
            <DialogDescription>
              A column's status is its cards' status. Every board keeps at least one Todo, In progress, and Done column.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="kanban-column-name">Name</Label>
            <Input
              id="kanban-column-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-invalid={nameError ? true : undefined}
              className="min-h-11"
            />
            {nameError && <p className="text-sm text-destructive">{nameError}</p>}
          </div>
          <div className="grid gap-2">
            <Label htmlFor="kanban-column-status">Status</Label>
            <Select value={status} onValueChange={(v) => setStatus(v as KanbanStatus)}>
              <SelectTrigger id="kanban-column-status" className="min-h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {statuses.map((st) => (
                  <SelectItem key={st} value={st}>
                    <span className="flex items-center gap-2">
                      <StatusIcon status={st} />
                      {statusLabel[st]}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {/* coreban's refusals here are about the status: the board's last column of one. */}
            {error && <p className="text-sm text-destructive">{error}</p>}
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" className="min-h-11" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="min-h-11" disabled={saveMutation.isPending}>
              {existing ? "Save" : "Add"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// The colours the menu offers, around the colour wheel. Labels set to a
// theme colour (chart-1..5) before these hues keep it, shown as it is.
const swatches: { color: KanbanLabelColor; name: string }[] = [
  { color: "danger", name: "Red" },
  { color: "orange", name: "Orange" },
  { color: "yellow", name: "Yellow" },
  { color: "green", name: "Green" },
  { color: "teal", name: "Teal" },
  { color: "blue", name: "Blue" },
  { color: "purple", name: "Purple" },
  { color: "pink", name: "Pink" },
  { color: "neutral", name: "Grey" },
];

// LabelColorMenu is a label's dot as a button that picks its colour: a
// swatch, or Automatic (its suggested colour, red for urgent-like names).
function LabelColorMenu({
  label,
  disabled,
  onPick,
}: {
  label: KanbanLabel;
  disabled?: boolean;
  onPick: (color: KanbanLabelColor | null) => void;
}) {
  const current = label.color ?? null;
  const swatch = (color: KanbanLabelColor | null, name: string, css: string) => (
    <DropdownMenuItem
      key={color ?? "auto"}
      aria-label={name}
      title={name}
      onSelect={() => color !== current && onPick(color)}
      className="flex h-11 w-11 items-center justify-center p-0 md:h-8 md:w-8"
    >
      <span
        aria-hidden
        className={cn(
          "flex h-6 w-6 items-center justify-center rounded-full md:h-5 md:w-5",
          color === current && "ring-2 ring-foreground ring-offset-2 ring-offset-popover",
        )}
        style={{ backgroundColor: css }}
      >
        {color === null && <span className="text-[9px] font-semibold text-background">A</span>}
      </span>
    </DropdownMenuItem>
  );
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          disabled={disabled}
          aria-label={`Colour of ${label.name}`}
          className="h-11 w-11 shrink-0 md:h-8 md:w-8"
        >
          <LabelDot label={label} className="h-3 w-3" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-auto">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Colour</DropdownMenuLabel>
        <div className="grid grid-cols-5 gap-1 p-1">
          {swatch(null, "Automatic", autoLabelColor(label.name))}
          {swatches.map((s) => swatch(s.color, s.name, swatchColor[s.color]))}
        </div>
        <p className="max-w-52 px-2 pb-1.5 text-[11px] leading-snug text-muted-foreground">
          A is automatic: red for urgent-like names, else picked from the name.
        </p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// LabelsDialog adds, renames, recolours, and deletes the board's labels.
export function LabelsDialog({
  boardId,
  columns,
  open,
  labels,
  onClose,
  onChanged,
}: {
  boardId: string;
  columns: KanbanColumn[];
  open: boolean;
  labels: KanbanLabel[];
  onClose: () => void;
  onChanged: () => void;
}) {
  const queue = useKanbanQueue(boardId, columns);
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<KanbanLabel | null>(null);
  const [error, setError] = useState("");

  const run = useMutation({
    mutationFn: async (
      op:
        | { kind: "create"; name: string }
        | { kind: "rename"; id: string; name: string }
        | { kind: "color"; label: KanbanLabel; color: KanbanLabelColor | null }
        | { kind: "delete"; id: string },
    ) => {
      if (op.kind === "create") await queue.createLabel(op.name);
      else if (op.kind === "rename") {
        await queue.editLabel(labels.find((l) => l.id === op.id) ?? { id: op.id, name: op.name }, { name: op.name });
      } else if (op.kind === "color") await queue.editLabel(op.label, { color: op.color });
      else await queue.deleteLabel(op.id);
    },
    onMutate: () => setError(""),
    onSuccess: (_, op) => {
      if (op.kind === "create") setNewName("");
      if (op.kind === "rename") setRenaming(null);
      onChanged();
    },
    onError: (err) => setError(errorText(err, "Couldn't change this board's labels")),
    onSettled: () => setDeleting(null),
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    if (!name || run.isPending) return;
    run.mutate({ kind: "create", name });
  };

  const saveRename = () => {
    const name = renaming?.name.trim();
    if (!renaming || !name || run.isPending) return;
    run.mutate({ kind: "rename", id: renaming.id, name });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Labels</DialogTitle>
          <DialogDescription>This board's labels. Apply them to cards from a card's editor.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleCreate} className="grid gap-2">
          <Label htmlFor="kanban-new-label">New label</Label>
          <div className="flex gap-2">
            <Input
              id="kanban-new-label"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="min-h-11"
            />
            <Button type="submit" className="min-h-11" disabled={run.isPending || !newName.trim()}>
              Add
            </Button>
          </div>
          {error && !renaming && <p className="text-sm text-destructive">{error}</p>}
        </form>
        {labels.length > 0 && (
          <ul className="divide-y divide-border rounded-lg border border-border">
            {labels.map((l) => (
              <li key={l.id} className="flex items-center gap-2 py-1 pl-3 pr-1">
                {renaming?.id === l.id ? (
                  <div className="grid flex-1 gap-2 py-1">
                    <Label htmlFor="kanban-rename-label">Rename {l.name}</Label>
                    <div className="flex gap-2">
                      <Input
                        id="kanban-rename-label"
                        value={renaming.name}
                        onChange={(e) => setRenaming({ id: l.id, name: e.target.value })}
                        autoFocus
                        className="min-h-11 flex-1"
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            saveRename();
                          }
                          if (e.key === "Escape") setRenaming(null);
                        }}
                      />
                      <Button variant="outline" className="min-h-11" onClick={saveRename} disabled={run.isPending}>
                        Save
                      </Button>
                    </div>
                    {error && <p className="text-sm text-destructive">{error}</p>}
                  </div>
                ) : (
                  <>
                    <LabelColorMenu
                      label={l}
                      disabled={run.isPending}
                      onPick={(color) => run.mutate({ kind: "color", label: l, color })}
                    />
                    <span className="flex-1 truncate text-sm">{l.name}</span>
                    <Button
                      variant="ghost"
                      className="min-h-11 md:min-h-8"
                      onClick={() => {
                        setError("");
                        setRenaming({ id: l.id, name: l.name });
                      }}
                    >
                      Rename
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-11 w-11 text-muted-foreground hover:text-destructive md:h-8 md:w-8"
                      aria-label={`Delete label ${l.name}`}
                      onClick={() => setDeleting(l)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </Button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
      <AlertDialog open={deleting !== null} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this label?</AlertDialogTitle>
            <AlertDialogDescription>
              "{deleting?.name}" is removed from this board and from every card that has it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="min-h-11">Cancel</AlertDialogCancel>
            <HoldToConfirm
              pending={run.isPending}
              onConfirm={() => deleting && run.mutate({ kind: "delete", id: deleting.id })}
            >
              Hold to delete
            </HoldToConfirm>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
