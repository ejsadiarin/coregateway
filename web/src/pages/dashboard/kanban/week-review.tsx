import { useId, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Archive, Repeat2, Target, type LucideIcon } from "lucide-react";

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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { useOutbox } from "@/contexts/outbox-context";
import { kanbanErrorText } from "@/lib/kanban";
import { cn } from "@/lib/utils";
import { fetchKanbanReview, fetchKanbanWeek, MAX_GOAL, MAX_RETRO, type KanbanWeekEdit } from "@/lib/kanban-weeks";
import { isPastWeek, weekLabel } from "@/lib/weeks";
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

// useWeekGoal is a week's goal, queued edits included, and how to save it.
function useWeekGoal(boardId: string, columns: KanbanColumn[], week: string, onSaved: () => void) {
  const outbox = useOutbox();
  const weekQuery = useQuery({ queryKey: weekKey(boardId, week), queryFn: () => fetchKanbanWeek(boardId, week) });
  const goal = withQueuedWeek(weekQuery.data, outbox.items, boardId, week)?.goal ?? null;
  return { goal, save: useWeekSave(boardId, columns, week, onSaved) };
}

// WeekGoalButton is the week strip's goal control: a target icon, lit when
// the week has a goal, that opens a small editor.
export function WeekGoalButton({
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
  const { goal, save } = useWeekGoal(boardId, columns, week, onSaved);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const inputId = useId();
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        if (o) setDraft(goal ?? "");
        setOpen(o);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          aria-label={goal ? `Week goal: ${goal}. Edit` : "Set a goal for the week"}
          title={goal ? "Edit the week's goal" : "Set a goal"}
          className={cn(
            "relative h-11 w-10 px-0 text-muted-foreground hover:text-foreground md:h-8 md:w-auto md:gap-1.5 md:px-2 md:text-xs [&_svg]:size-[18px] md:[&_svg]:size-4",
            goal && "text-primary hover:text-primary",
          )}
        >
          <Target aria-hidden />
          <span className="hidden lg:inline">Goal</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent portal={false} align="end" className="w-80">
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate({ goal: draft.trim() || null }, { onSuccess: () => setOpen(false) });
          }}
        >
          <Label htmlFor={inputId} className="font-mono text-[10px] font-normal uppercase tracking-[0.18em] text-muted-foreground">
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
          {save.error && <p className="text-sm text-destructive">{kanbanErrorText(save.error, "Couldn't save the goal")}</p>}
          <div className="flex justify-end gap-2">
            {goal && (
              <Button
                type="button"
                variant="ghost"
                className="mr-auto min-h-11 text-muted-foreground md:min-h-8"
                onClick={() => save.mutate({ goal: null }, { onSuccess: () => setOpen(false) })}
              >
                Clear
              </Button>
            )}
            <Button type="submit" className="min-h-11 md:min-h-8" disabled={save.isPending}>
              Save goal
            </Button>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}

// WeekGoal shows the week's goal under the week strip, one quiet line, only
// once the week has one: no goal, no row.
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
  const { goal } = useWeekGoal(boardId, columns, week, onSaved);
  if (!goal) return null;
  return (
    <p className="flex items-center gap-2 border-b border-border px-4 py-1.5 text-[13px] md:px-6">
      <Target className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden />
      <span className="sr-only">Week goal: </span>
      <span className="min-w-0 break-words">{goal}</span>
    </p>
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
            {weekLabel(week)}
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
