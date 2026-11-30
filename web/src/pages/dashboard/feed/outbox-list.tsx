import { useState } from "react";
import { AlertTriangle, Clock, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { OutboxItem } from "@/lib/outbox";
import { noteBody } from "@/lib/outbox-notes";
import type { EditShows } from "@/lib/outbox-edits";
import { noteClock } from "@/lib/feed";
import { money } from "@/lib/ledger";

// What the Outbox queue holds (ADR-0009): a count that opens the list of
// what hasn't sent yet, by the Feed's composer and on the budget pages.

export interface QueueActions {
  retry(item: OutboxItem): void;
  // Only a note can be edited in the queue.
  edit?(item: OutboxItem): void;
  discard(item: OutboxItem): void;
  // A refused board save keeps its drawing to save as a file.
  copy?(item: OutboxItem): void;
}

const recordLine = (kind: string, record: { description?: string; amount?: unknown; currency?: string }) =>
  `${kind}: ${record.description || "(no description)"} · ${money(Number(record.amount ?? 0), record.currency || "PHP")}`;

const preview = (item: OutboxItem) => {
  const kind = /\/incomes(\/|$)/.test(item.path) ? "income" : "expense";
  const shows = item.shows as EditShows | undefined;
  const k = item.shows as
    | {
        column?: { name?: string };
        card?: { title?: string };
        label?: { name?: string };
        reminder?: { message?: string };
        on?: boolean;
      }
    | undefined;
  if (item.kind === "board") return `New board: ${(item.body as { title: string }).title}`;
  if (item.kind === "board-title") return `Board renamed to ${(item.body as { title: string }).title}`;
  if (item.kind === "board-save") return `Drawing on ${(item.shows as { title?: string } | undefined)?.title || "a board"}`;
  if (item.kind === "board-delete") return `Deleted board: ${(item.shows as { title?: string } | undefined)?.title || "a board"}`;
  if (item.kind === "kanban-board") return `New kanban board: ${(item.body as { name?: string }).name || "a board"}`;
  if (item.kind === "kanban-board-title") return `Kanban board renamed to ${(item.body as { name?: string }).name || ""}`;
  if (item.kind === "kanban-board-delete") return "Deleted a kanban board";
  if (item.kind === "kanban-column") return `New column: ${k?.column?.name || ""}`;
  if (item.kind === "kanban-column-edit") return `Edited column: ${k?.column?.name || ""}`;
  if (item.kind === "kanban-column-move") return "Moved a column";
  if (item.kind === "kanban-column-delete") return "Deleted a column";
  if (item.kind === "kanban-card") return `New card: ${k?.card?.title || ""}`;
  if (item.kind === "kanban-card-edit") return `Edited card: ${k?.card?.title || ""}`;
  if (item.kind === "kanban-card-move") return "Moved a card";
  if (item.kind === "kanban-card-delete") return "Deleted a card";
  if (item.kind === "kanban-label") return `New label: #${k?.label?.name || ""}`;
  if (item.kind === "kanban-label-edit") return `Label renamed to #${k?.label?.name || ""}`;
  if (item.kind === "kanban-label-delete") return "Deleted a label";
  if (item.kind === "kanban-card-label") return `${k?.on ? "Applied" : "Removed"} label #${k?.label?.name || ""}`;
  if (item.kind === "kanban-reminder") return `New reminder: ${k?.reminder?.message || ""}`;
  if (item.kind === "kanban-reminder-edit") return `Edited reminder: ${k?.reminder?.message || ""}`;
  if (item.kind === "kanban-reminder-delete") return "Deleted a reminder";
  if (item.kind === "record-tag") return `A tag on a new ${kind}`;
  if (item.kind === "record-tag-change") return `A tag on an ${kind}`;
  if (item.kind === "tag") return `New tag: #${shows?.tag?.name || (item.body as { name?: string }).name || ""}`;
  if (item.kind === "record-note" || item.kind === "record-sync") return "A new record's Feed note";
  if (item.kind === "note-edit") return `Edited note: ${shows?.note?.text || "(no text)"}`;
  if (item.kind === "note-archive") {
    const archived = (item.body as { archived?: boolean }).archived;
    return `${archived ? "Archived" : "Restored"} a note${shows?.note?.text ? `: ${shows.note.text}` : ""}`;
  }
  if (item.kind === "note-delete") return `Deleted a note${shows?.note?.text ? `: ${shows.note.text}` : ""}`;
  if (item.kind === "note-snapshot") return "A deleted record's last content";
  if (item.kind === "record-edit") return `Edited ${shows?.record ? recordLine(kind, shows.record) : `a ${kind}`}`;
  if (item.kind === "record-delete") return `Deleted ${shows?.record ? recordLine(kind, shows.record) : `a ${kind}`}`;
  if (item.kind === "record-note-delete") return `A deleted ${kind}'s Feed note`;
  if (item.kind === "record") {
    const b = item.body as { description?: string; amount: number; currency: string };
    return recordLine(kind, b);
  }
  const files = item.files?.length ?? 0;
  const attached = files === 1 ? "1 attachment" : `${files} attachments`;
  return noteBody(item).text || (files > 0 ? `(${attached})` : "(no text)");
};

// copyable tells an item whose content the queue keeps for a copy.
const copyable = (item: OutboxItem) =>
  [
    "board-save",
    "note-edit",
    "note-archive",
    "note-delete",
    "record-edit",
    "record-delete",
    "kanban-board",
    "kanban-column",
    "kanban-card",
    "kanban-card-edit",
    "kanban-reminder",
    "kanban-reminder-edit",
  ].includes(item.kind);

// RefusedActions is a couldn't send note's reason and what can be done.
export function RefusedActions({ item, actions }: { item: OutboxItem; actions: QueueActions }) {
  return (
    <div role="alert" className="ml-auto grid max-w-[85%] gap-1 text-right">
      <p className="text-xs text-destructive">
        <AlertTriangle className="mr-1.5 inline h-3.5 w-3.5 align-[-2px]" aria-hidden />
        Couldn't send: {item.reason}
      </p>
      <div className="flex justify-end gap-1">
        <Button variant="ghost" className="min-h-11" onClick={() => actions.retry(item)}>
          Retry
        </Button>
        {actions.edit && item.kind === "note" && (
          <Button variant="ghost" className="min-h-11" onClick={() => actions.edit?.(item)}>
            Edit
          </Button>
        )}
        {actions.copy && copyable(item) && (
          <Button variant="ghost" className="min-h-11" onClick={() => actions.copy?.(item)}>
            {item.kind === "board-save" ? "Save a copy" : "Copy"}
          </Button>
        )}
        <Button variant="ghost" className="min-h-11 text-destructive" onClick={() => actions.discard(item)}>
          Discard
        </Button>
      </div>
    </div>
  );
}

export function OutboxCount({ items, actions }: { items: OutboxItem[]; actions: QueueActions }) {
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  const refused = items.filter((i) => i.state === "refused").length;
  const waiting = items.length - refused;
  const label = [waiting > 0 && `${waiting} waiting to send`, refused > 0 && `${refused} couldn't send`]
    .filter(Boolean)
    .join(" · ");
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className="min-h-11 justify-start gap-1.5 px-2 font-mono text-[11px] uppercase tracking-[0.14em] text-muted-foreground"
        onClick={() => setOpen(true)}
      >
        {refused > 0 ? (
          <AlertTriangle className="h-3.5 w-3.5 text-destructive" aria-hidden />
        ) : (
          <Clock className="h-3.5 w-3.5" aria-hidden />
        )}
        {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Waiting to send</DialogTitle>
            <DialogDescription>
              Kept on this device and sent as soon as there's a connection, in the order you wrote them.
            </DialogDescription>
          </DialogHeader>
          <ul className="grid gap-3">
            {items.map((item) => (
              <li key={item.key} className="grid gap-1 border-b border-border/50 pb-3 last:border-0">
                <div className="flex items-start gap-2">
                  {item.state === "refused" ? (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-label="Couldn't send" />
                  ) : (
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-label="Waiting to send" />
                  )}
                  <p className="min-w-0 flex-1 line-clamp-3 whitespace-pre-wrap break-words text-sm">{preview(item)}</p>
                  <time
                    dateTime={item.made_at}
                    className="shrink-0 font-mono text-[10px] uppercase tabular-nums tracking-[0.18em] text-muted-foreground"
                  >
                    {noteClock(item.made_at)}
                  </time>
                </div>
                {item.state === "refused" ? (
                  <RefusedActions
                    item={item}
                    actions={{
                      ...actions,
                      edit:
                        actions.edit &&
                        ((i) => {
                          setOpen(false);
                          actions.edit?.(i);
                        }),
                    }}
                  />
                ) : (
                  item.attempts > 0 && (
                    <div className="flex items-center justify-end gap-2">
                      <p className="text-right text-xs text-muted-foreground">
                        Tried {item.attempts} {item.attempts === 1 ? "time" : "times"}; trying again soon.
                      </p>
                      {/* Sends it now instead of waiting out the backoff. */}
                      <Button variant="ghost" className="min-h-11 shrink-0" onClick={() => actions.retry(item)}>
                        <RotateCw className="mr-1.5 h-3.5 w-3.5" aria-hidden />
                        Retry now
                      </Button>
                    </div>
                  )
                )}
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
