import { useId, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Archive, Pencil, Repeat2, Target, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useOutbox } from "@/contexts/outbox-context";
import { kanbanErrorText } from "@/lib/kanban";
import { cn } from "@/lib/utils";
import { fetchKanbanReview, fetchKanbanWeek, MAX_GOAL, MAX_RETRO, type KanbanWeekEdit } from "@/lib/kanban-weeks";
import { isPastWeek, weekLabel, weekRange } from "@/lib/weeks";
import type { KanbanCard, KanbanColumn } from "@/types/kanban";
import { withQueuedWeek } from "./kanban-outbox";
import { ProgressRing, StatusIcon } from "./kanban-ui";
import { useKanbanQueue } from "./use-kanban-queue";

// A week's goal and its Week review (coreban ADR-0008): what the week is
// for, what was completed, slipped or archived in it, and the owner's retro
// note. Both save through the Outbox.

const weekKey = (boardId: string, week: string) => ["kanban", "board", boardId, "weeks", week] as const;

// useWeekSave saves a week's goal or retro note, the board read again after.
function useWeekSave(boardId: string, columns: KanbanColumn[], week: string, onSaved: () => void) {
  const queue = useKanbanQueue(boardId, columns);
  return useMutation({
    mutationFn: (edit: KanbanWeekEdit) => queue.editWeek(week, edit),
    onSettled: onSaved,
  });
}

// WeekGoal shows the week's goal on the week board and edits it in place.
export function WeekGoal({
  boardId,
  columns,
  week,
  onSaved,
}: {
  boardId: string;
  columns: KanbanColumn[];
  week: string;
  onSaved: () => void;
}) {
  const outbox = useOutbox();
  const weekQuery = useQuery({ queryKey: weekKey(boardId, week), queryFn: () => fetchKanbanWeek(boardId, week) });
  const goal = withQueuedWeek(weekQuery.data, outbox.items, boardId, week)?.goal ?? null;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const save = useWeekSave(boardId, columns, week, onSaved);
  const inputId = useId();

  if (editing) {
    return (
      <form
        className="flex flex-wrap items-end gap-2 border-b border-border px-4 py-2 md:px-6"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate({ goal: draft.trim() || null }, { onSuccess: () => setEditing(false) });
        }}
      >
        <div className="grid min-w-0 max-w-xl flex-1 basis-64 gap-1.5">
          <Label
            htmlFor={inputId}
            className="font-mono text-[10px] font-normal uppercase tracking-[0.18em] text-muted-foreground"
          >
            Goal for {weekLabel(week)}
          </Label>
          <Input
            id={inputId}
            value={draft}
            maxLength={MAX_GOAL}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="What this week is for"
            className="min-h-11 md:min-h-9"
            autoFocus
          />
        </div>
        <Button type="button" variant="ghost" className="min-h-11 md:min-h-9" onClick={() => setEditing(false)}>
          Cancel
        </Button>
        <Button type="submit" className="min-h-11 md:min-h-9" disabled={save.isPending}>
          Save goal
        </Button>
        {save.error && (
          <p className="basis-full text-sm text-destructive">{kanbanErrorText(save.error, "Couldn't save the goal")}</p>
        )}
      </form>
    );
  }
  return (
    <div className="flex items-center gap-2 border-b border-border px-4 py-1 md:px-6">
      <Target className="h-4 w-4 shrink-0 text-primary" aria-hidden />
      {goal ? (
        <p className="min-w-0 break-words text-[13px] font-medium">
          <span className="sr-only">Week goal: </span>
          <span>{goal}</span>
        </p>
      ) : (
        <p className="text-[13px] text-muted-foreground">No goal for this week.</p>
      )}
      <Button
        variant="ghost"
        className="h-11 shrink-0 text-xs text-muted-foreground hover:text-foreground md:h-8"
        onClick={() => {
          setDraft(goal ?? "");
          setEditing(true);
        }}
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden />
        {goal ? "Edit goal" : "Set a goal"}
      </Button>
    </div>
  );
}

const groups = [
  { key: "completed", title: "Completed", icon: <StatusIcon status="done" /> },
  { key: "slipped", title: "Slipped", icon: <GroupIcon icon={Repeat2} className="text-[var(--chart-4)]" /> },
  { key: "archived", title: "Archived", icon: <GroupIcon icon={Archive} /> },
  { key: "remaining", title: "Remaining", icon: <StatusIcon status="todo" /> },
] as const;

function GroupIcon({ icon: Icon, className }: { icon: LucideIcon; className?: string }) {
  return <Icon className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground", className)} aria-hidden />;
}

// ReviewDialog is a week's Week review, with its retro note to write.
export function ReviewDialog({
  boardId,
  columns,
  week,
  current,
  open,
  onClose,
  onSaved,
}: {
  boardId: string;
  columns: KanbanColumn[];
  week: string;
  current: string;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const outbox = useOutbox();
  const reviewQuery = useQuery({
    queryKey: [...weekKey(boardId, week), "review"],
    queryFn: () => fetchKanbanReview(boardId, week),
    enabled: open,
  });
  // Queued goal and retro edits show on the review coreban gave.
  const review = reviewQuery.data && withQueuedWeek(reviewQuery.data, outbox.items, boardId, week);
  const ended = isPastWeek(week, current);
  const goalId = useId();

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Week review</DialogTitle>
          <DialogDescription>
            {weekLabel(week)}, {weekRange(week)}
            {ended ? "." : ": the week so far."}
          </DialogDescription>
        </DialogHeader>
        {reviewQuery.error && !review ? (
          <p className="text-sm text-destructive">{kanbanErrorText(reviewQuery.error, "Couldn't load this review")}</p>
        ) : !review ? (
          <div className="h-40 animate-pulse rounded-lg bg-muted" aria-busy="true" />
        ) : (
          <>
            <p className="flex items-center gap-2 text-xs tabular-nums text-muted-foreground">
              <ProgressRing
                done={review.completed.length}
                total={review.completed.length + review.slipped.length + review.remaining.length}
              />
              {review.completed.length} completed · {review.slipped.length} slipped · {review.archived.length} archived
              {review.remaining.length > 0 && ` · ${review.remaining.length} remaining`}
            </p>
            <section aria-labelledby={goalId}>
              <h3 id={goalId} className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                Goal
              </h3>
              <p className={review.goal ? "mt-1 text-sm" : "mt-1 text-sm text-muted-foreground"}>
                {review.goal ?? "No goal was set."}
              </p>
            </section>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {groups
                .filter((g) => g.key !== "remaining" || review.remaining.length > 0)
                .map((g) => (
                  <ReviewGroup key={g.key} title={g.title} icon={g.icon} cards={review[g.key]} />
                ))}
            </div>
            <RetroForm
              boardId={boardId}
              columns={columns}
              week={week}
              retro={review.retro}
              onSaved={onSaved}
            />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReviewGroup({ title, icon, cards }: { title: string; icon: React.ReactNode; cards: KanbanCard[] }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="rounded-lg border border-border p-3">
      <h3 id={id} className="flex items-center gap-2 text-[13px] font-semibold">
        {icon}
        <span className="flex-1">{title}</span>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">{cards.length}</span>
      </h3>
      {cards.length === 0 ? (
        <p className="mt-1 text-xs text-muted-foreground">None.</p>
      ) : (
        <ul className="mt-2 grid gap-1">
          {cards.map((k) => (
            <li key={k.id} className="break-words text-[13px] text-muted-foreground">
              {k.title}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function RetroForm({
  boardId,
  columns,
  week,
  retro,
  onSaved,
}: {
  boardId: string;
  columns: KanbanColumn[];
  week: string;
  retro: string | null;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState(retro ?? "");
  const [saved, setSaved] = useState(false);
  const fieldId = useId();
  // A newer note read back (another device, or this one's send) replaces a
  // draft left untouched; one being written stays.
  const [base, setBase] = useState(retro);
  if (retro !== base) {
    setBase(retro);
    if (draft.trim() === (base ?? "")) setDraft(retro ?? "");
  }
  const save = useWeekSave(boardId, columns, week, onSaved);
  const changed = draft.trim() !== (retro ?? "");
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        setSaved(false);
        save.mutate({ retro: draft.trim() || null }, { onSuccess: () => setSaved(true) });
      }}
    >
      <Label htmlFor={fieldId}>Retro note</Label>
      <Textarea
        id={fieldId}
        value={draft}
        maxLength={MAX_RETRO}
        onChange={(e) => {
          setDraft(e.target.value);
          setSaved(false);
        }}
        placeholder="What went well, what didn't, what to change next week"
        className="min-h-32 text-sm leading-relaxed"
      />
      {save.error && <p className="text-sm text-destructive">{kanbanErrorText(save.error, "Couldn't save the note")}</p>}
      <DialogFooter className="items-center gap-2">
        {saved && !changed && <p className="text-xs text-muted-foreground" role="status">Saved.</p>}
        <Button type="submit" className="min-h-11" disabled={save.isPending || !changed}>
          Save note
        </Button>
      </DialogFooter>
    </form>
  );
}
