import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowLeft,
  Bell,
  BellPlus,
  Check,
  CalendarClock,
  CalendarRange,
  ChevronDown,
  ChevronRight,
  Columns3,
  CornerLeftUp,
  FolderInput,
  Link2,
  ListChecks,
  Plus,
  SquarePen,
  Tag,
  Trash2,
  Unlink,
  X,
} from "lucide-react";

import { MarkdownEditor, type MarkdownEditorHandle } from "@/components/markdown/markdown-editor";
import { NoteMarkdown } from "@/components/markdown/note-markdown";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HoldToConfirm } from "@/components/ui/hold-to-confirm";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useSheetClose, useSheetIsPhone } from "@/components/budget/ledger/use-sheet-close";
import { useOutbox } from "@/contexts/outbox-context";
import { useUserTimezone } from "@/hooks/use-user-timezone";
import { fetchKanbanBoards, fetchKanbanCards, fetchKanbanReminders, kanbanErrorText } from "@/lib/kanban";
import { columnOption, statusLabel } from "@/lib/kanban-columns";
import { datesOf, dueOf, editorDueOf, type CardDates } from "@/lib/card-dates";
import { describeSchedule, reminderStatus, todayIn, wallNowIn } from "@/lib/kanban-schedule";
import { defaultReminders, describeOffset, reminderAt, type DueOffset, type EditorDue } from "@/lib/due-reminders";
import { cn } from "@/lib/utils";
import { isPastWeek, weekLabel, weekOptions } from "@/lib/weeks";
import type {
  KanbanCard,
  KanbanCardEdit,
  KanbanColumn,
  KanbanLabel,
  KanbanReminder,
  KanbanSubtask,
} from "@/types/kanban";
import { CardDatesButton } from "./card-dates";
import { CardSheet } from "./card-sheet";
import { ReminderForm } from "./reminders";
import { CustomOffsetForm, DueReminderMenu, PickTimeForm } from "./due-reminder-menu";
import { withQueuedReminders } from "./reminders-outbox";
import { useKanbanQueue } from "./use-kanban-queue";
import { useRemindersQueue } from "./use-reminders-queue";
import { labelTint, timeAgo } from "./board-logic";
import { BoardMark, LabelDot, ProgressBar, StatusIcon } from "./kanban-ui";
import { parentOptions, progress, subtaskOptions } from "./subtask-logic";

// CardEditor opens a card as an issue opens in a tracker: its title, its
// description, then its properties as quiet rows (a row with nothing in it,
// as no parent or no reminders, stays out of the way until added), then its
// subtasks. Everything saves as it changes: a title or description when you
// leave it, a date when its picker closes, the rest at once. There is no
// Save: closing the card keeps what was written.
export function CardEditor({
  boardId,
  boardName,
  card,
  columns,
  labels,
  currentWeek,
  onClose,
  onSaved,
  onMove,
  onOpenCard,
  onNewSubtask,
  onTransferred,
  back,
  asSheet = false,
}: {
  boardId: string;
  boardName?: string;
  card: KanbanCard | null;
  columns: KanbanColumn[];
  labels: KanbanLabel[];
  // On a weekly board, the owner's this week: the card can be planned.
  currentWeek?: string;
  onClose: () => void;
  onSaved: () => void;
  onMove: (columnId: string) => void;
  // onOpenCard opens another card of the board in the editor: a subtask,
  // or the card this one is a subtask of. Without it they aren't links.
  onOpenCard?: (id: string) => void;
  // onNewSubtask opens New card with this card picked as the parent.
  onNewSubtask?: (parent: KanbanCard) => void;
  // onTransferred follows the card to the board it was moved to.
  onTransferred?: (board: string) => void;
  // back names the card this one was opened from, in its editor: the
  // header's Back goes there, as closing does (coregateway#186).
  back?: { title: string; onBack: () => void };
  // asSheet opens it as the Budget's sheets open at every width, a card in
  // the middle of a wider screen rather than a side panel, as the Feed does
  // (coregateway#161).
  asSheet?: boolean;
}) {
  const initialPlan = card?.week === null ? "backlog" : (card?.week ?? "");
  const [plan, setPlan] = useState(initialPlan);
  // A card in a past week stays in its record.
  const planLocked = isPastWeek(card?.week, currentWeek);
  const [title, setTitle] = useState(card?.title ?? "");
  const [description, setDescription] = useState(card?.description ?? "");
  // The card's due: none, a day (with a time), or a range (coreban#62).
  const [dates, setDates] = useState<CardDates | null>(() => datesOf(card?.due));
  const zone = useUserTimezone().data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [error, setError] = useState("");
  const formId = useId();

  const queue = useKanbanQueue(boardId, columns);
  // On a phone the card is a sheet across the bottom, swiped down to close,
  // as the Budget's are (coregateway#161); closing it plays its exit first.
  const phone = useSheetIsPhone();
  const inSheet = phone || asSheet;
  const sheet = useSheetClose(onClose);
  const close = inSheet ? sheet.close : onClose;
  const done = () => {
    onSaved();
    close();
  };
  const saveMutation = useMutation({
    mutationFn: (edit: KanbanCardEdit) => queue.editCard(card!, edit),
    onSuccess: (_, edit) => (edit.archived ? done() : onSaved()),
    onError: (err) => setError(kanbanErrorText(err, "Couldn't save this card")),
  });
  // Labels apply at once, apart from Save.
  const labelMutation = useMutation({
    mutationFn: ({ label, on }: { label: KanbanLabel; on: boolean }) => queue.setCardLabel(card!, label, on),
    onMutate: () => setError(""),
    onSuccess: onSaved,
    onError: (err) => setError(kanbanErrorText(err, "Couldn't change this card's labels")),
  });
  const applied = new Set(card?.labels.map((l) => l.id));

  // Move to board: the owner's other boards, the card and its subtasks
  // going together (coreban#74).
  const boardsQuery = useQuery({ queryKey: ["kanban", "boards"], queryFn: fetchKanbanBoards });
  const otherBoards = (boardsQuery.data ?? []).filter((b) => b.id !== boardId);
  const transferMutation = useMutation({
    mutationFn: (target: string) => {
      gone.current = true;
      return queue.transferCard(card!, target);
    },
    onMutate: () => setError(""),
    onSuccess: (_, target) => {
      onSaved();
      if (onTransferred) onTransferred(target);
      else close();
    },
    onError: (err) => setError(kanbanErrorText(err, "Couldn't move this card to the board")),
  });

  // A card deleted or sent to another board has nothing left to save here.
  const gone = useRef(false);
  const deleteMutation = useMutation({
    mutationFn: () => {
      gone.current = true;
      return queue.deleteCard(card!.id);
    },
    onSuccess: done,
    onError: (err) => setError(kanbanErrorText(err, "Couldn't delete this card")),
  });

  // saved is what was last saved (or opened with), so a field saves only
  // what changed since, once.
  const saved = useRef({
    title: card?.title ?? "",
    description: card?.description ?? "",
    due: JSON.stringify(dueOf(datesOf(card?.due))),
    plan: initialPlan,
  });
  // pendingEdit is what changed since the last save, or null (with the
  // problem shown) when it can't be saved as it stands. over names a value
  // just picked, which this render's state doesn't hold yet.
  const pendingEdit = (over: { dates?: CardDates | null; plan?: string } = {}): KanbanCardEdit | null => {
    if (!card) return null;
    const t = title.trim();
    setError(t ? "" : "A card needs a title.");
    if (!t) return null;
    const edit: KanbanCardEdit = {};
    if (t !== saved.current.title) edit.title = t;
    if (description !== saved.current.description) edit.description = description;
    const due = dueOf("dates" in over ? (over.dates ?? null) : dates);
    if (JSON.stringify(due) !== saved.current.due) edit.due = due;
    const p = over.plan ?? plan;
    if (currentWeek && p !== saved.current.plan) edit.week = p === "backlog" ? null : p;
    return edit;
  };
  // A card getting its first date takes the default reminders
  // (defaultReminders), as New card picks them, unless reminders are on it
  // already. Called before the edit is marked saved.
  const reminderQueue = useRemindersQueue();
  const queryClient = useQueryClient();
  const addDefaultReminders = (edit: KanbanCardEdit, d: CardDates | null) => {
    const due = editorDueOf(d);
    if (!card || !edit.due || !due || saved.current.due !== "null") return;
    const offsets = defaultReminders(due, wallNowIn(new Date(), zone));
    if (offsets.length === 0) return;
    void (async () => {
      const have = await queryClient
        .ensureQueryData({
          queryKey: ["kanban", "reminders", "card", card.id],
          queryFn: () => fetchKanbanReminders(card.id),
        })
        .catch(() => []);
      if (have.length > 0) return;
      for (const o of offsets) {
        const at = reminderAt(due, o);
        if (at) await reminderQueue.create({ message: "", schedule: { kind: "once", at }, card });
      }
      void queryClient.invalidateQueries({ queryKey: ["kanban", "reminders"] });
    })().catch(() => {});
  };
  // markSaved records an edit as saved.
  const markSaved = (edit: KanbanCardEdit) => {
    if (edit.title !== undefined) saved.current.title = edit.title;
    if (edit.description !== undefined) saved.current.description = edit.description;
    if (edit.due !== undefined) saved.current.due = JSON.stringify(edit.due);
    if (edit.week !== undefined) saved.current.plan = edit.week === null ? "backlog" : edit.week;
  };

  // commit saves what changed, if anything did.
  const commit = (over?: { dates?: CardDates | null; plan?: string }) => {
    const edit = pendingEdit(over);
    if (!edit || Object.keys(edit).length === 0) return;
    addDefaultReminders(edit, over && "dates" in over ? (over.dates ?? null) : dates);
    markSaved(edit);
    saveMutation.mutate(edit);
  };
  // A card swapped for another (a subtask opened) or closed by Back keeps
  // what was written in it too.
  const flush = useRef(() => {});
  flush.current = () => {
    const edit = card && !gone.current && title.trim() ? pendingEdit() : null;
    if (!edit || Object.keys(edit).length === 0) return;
    addDefaultReminders(edit, dates);
    markSaved(edit);
    void queue.editCard(card!, edit).then(onSaved, () => {});
  };
  useEffect(() => () => flush.current(), []);
  const save = () => {
    commit();
    close();
  };

  // Archiving keeps any edits made in the form.
  const handleArchive = () => {
    if (saveMutation.isPending) return;
    const edit = pendingEdit();
    if (edit) {
      markSaved(edit);
      saveMutation.mutate({ ...edit, archived: true });
    }
  };
  // Parent and reminders rows show once the card has one, or once asked for.
  const [showParent, setShowParent] = useState(false);
  const [showReminders, setShowReminders] = useState(false);

  const column = columns.find((c) => c.id === card?.column_id);
  // A ghost control inside a property row: no box until hovered or focused.
  const ghost =
    "min-h-11 border-transparent bg-transparent px-2 shadow-none hover:bg-muted/50 focus:border-border md:min-h-8";

  // Cmd/Ctrl+Enter saves from anywhere in the panel.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      save();
    }
  };
  const status = `Status: ${card ? statusLabel[card.status] : ""}, from its column.`;
  const panel = (
      <>
        <header
          className={cn(
            "flex h-12 shrink-0 items-center gap-1 border-b border-border md:pl-6",
            back ? "pl-1" : "pl-4",
            inSheet ? "pr-2" : "pr-12",
          )}
        >
          {back && (
            <Button
              type="button"
              variant="ghost"
              onClick={back.onBack}
              aria-label={`Back to ${back.title}`}
              title={`Back to ${back.title}`}
              className="-ml-2 mr-auto h-11 min-w-0 max-w-[60%] shrink justify-start md:mr-0 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground md:h-8 md:max-w-[45%]"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
              <span className="truncate">{back.title}</span>
            </Button>
          )}
          {back && <span className="mx-2 hidden h-4 w-px shrink-0 bg-border md:block" aria-hidden />}
          {/* On a phone, Back takes the breadcrumb's place. */}
          <p
            className={cn(
              "min-w-0 flex-1 items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground",
              back ? "hidden md:flex" : "flex",
            )}
          >
            <span className="truncate">{boardName ?? "Board"}</span>
            <ChevronRight className="h-3 w-3 shrink-0" aria-hidden />
            {card && <StatusIcon status={card.status} className="h-3 w-3" />}
            <span className="truncate">{column?.name ?? "Card"}</span>
          </p>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                aria-label="Move to board"
                title="Move to another board, with its subtasks"
                className="h-11 min-w-11 px-2 text-xs text-muted-foreground hover:text-foreground md:h-8 md:min-w-8"
                disabled={transferMutation.isPending || !card}
              >
                <FolderInput className="h-4 w-4" aria-hidden />
                <span className="hidden md:inline">Move</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-80 w-64 overflow-y-auto">
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                Move to board{card?.subtasks?.length ? ", with its subtasks" : ""}
              </DropdownMenuLabel>
              {boardsQuery.isLoading ? (
                <p className="px-2 py-1.5 text-xs text-muted-foreground">Loading…</p>
              ) : otherBoards.length === 0 ? (
                <p className="px-2 py-1.5 text-xs text-muted-foreground">No other board yet.</p>
              ) : (
                otherBoards.map((b) => (
                  <DropdownMenuItem
                    key={b.id}
                    className="min-h-11 gap-2.5 md:min-h-8"
                    onSelect={() => transferMutation.mutate(b.id)}
                  >
                    <BoardMark name={b.name} className="h-5 w-5 text-[10px]" />
                    <span className="truncate">{b.name}</span>
                  </DropdownMenuItem>
                ))
              )}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            type="button"
            variant="ghost"
            aria-label="Archive"
            title="Archive (keeps your edits)"
            className="h-11 min-w-11 px-2 text-xs text-muted-foreground hover:text-foreground md:h-8 md:min-w-8"
            disabled={saveMutation.isPending}
            onClick={handleArchive}
          >
            <Archive className="h-4 w-4" aria-hidden />
            <span className="hidden md:inline">Archive</span>
          </Button>
          <HoldToConfirm
            className="min-h-11 min-w-11 border-transparent bg-transparent px-2 text-xs text-muted-foreground hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive data-[holding]:text-destructive md:min-h-8 md:min-w-8"
            onConfirm={() => deleteMutation.mutate()}
            pending={deleteMutation.isPending}
          >
            <span className="inline-flex items-center gap-1.5">
              <Trash2 className="h-4 w-4" aria-hidden />
              <span className="sr-only md:not-sr-only">Hold to delete</span>
            </span>
          </HoldToConfirm>
          {inSheet && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Close"
              title="Close (Esc). What you wrote is kept."
              className="h-11 w-11 shrink-0 text-muted-foreground hover:text-foreground md:h-8 md:w-8"
              onClick={save}
            >
              <X className="h-4 w-4" aria-hidden />
            </Button>
          )}
        </header>

        {/* Not a form: the reminders inside hold forms of their own. */}
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] content-start gap-4 overflow-y-auto p-4 md:p-6">
          <div>
            <Label htmlFor={`${formId}-title`} className="sr-only">
              Title
            </Label>
            <Textarea
              id={`${formId}-title`}
              rows={1}
              value={title}
              onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))}
              onBlur={() => commit()}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  e.currentTarget.blur();
                }
              }}
              placeholder="Card title"
              className="-mx-2 min-h-11 w-[calc(100%+1rem)] max-w-[calc(100%+1rem)] resize-none border-transparent bg-transparent px-2 py-1.5 text-lg font-semibold leading-snug tracking-tight shadow-none [field-sizing:content] hover:border-border focus-visible:border-border dark:bg-transparent md:text-xl"
            />
            {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
          </div>

          <Description
            id={`${formId}-description`}
            value={description}
            onChange={setDescription}
            onDone={() => commit()}
          />

          <div aria-label="Properties" role="group" className="-mx-2 grid">
            <Property icon={<Columns3 className="h-4 w-4" aria-hidden />} label="Column" htmlFor={`${formId}-column`}>
              <Select value={card?.column_id} onValueChange={onMove}>
                <SelectTrigger id={`${formId}-column`} className={ghost}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {columns.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      <span className="flex items-center gap-2">
                        <StatusIcon status={c.status} />
                        {columnOption(c)}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Property>

            {currentWeek && card && card.week !== undefined && (
              <Property
                icon={<CalendarRange className="h-4 w-4" aria-hidden />}
                label="Week"
                htmlFor={`${formId}-week`}
              >
                <Select
                  value={plan}
                  onValueChange={(p) => {
                    setPlan(p);
                    commit({ plan: p });
                  }}
                  disabled={planLocked}
                >
                  <SelectTrigger
                    id={`${formId}-week`}
                    className={ghost}
                    title={planLocked ? "In a past week, which stays as it was." : undefined}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {planLocked && card.week && <SelectItem value={card.week}>{weekLabel(card.week)}</SelectItem>}
                    {weekOptions(currentWeek, card.week).map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Property>
            )}

            <Property icon={<CalendarClock className="h-4 w-4" aria-hidden />} label="Date">
              <CardDatesButton
                value={dates}
                onChange={setDates}
                today={todayIn(new Date(), zone)}
                onDone={(d) => commit({ dates: d })}
              />
            </Property>

            <Property icon={<Tag className="h-4 w-4" aria-hidden />} label="Labels">
              {labels.length === 0 ? (
                <p className="px-2 py-1 text-xs leading-relaxed text-muted-foreground">
                  None on this board. Add them from Labels in the board's header.
                </p>
              ) : (
                <div role="group" aria-label="Labels" className="flex flex-wrap gap-1.5 px-1 md:py-0.5">
                  {labels.map((l) => {
                    const on = applied.has(l.id);
                    return (
                      <button
                        key={l.id}
                        type="button"
                        aria-pressed={on}
                        disabled={labelMutation.isPending}
                        onClick={() => labelMutation.mutate({ label: l, on: !on })}
                        style={on ? labelTint(l) : undefined}
                        className={cn(
                          "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors disabled:opacity-60 md:min-h-7",
                          !on &&
                            "border-dashed border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground",
                        )}
                      >
                        <LabelDot label={l} className={on ? undefined : "opacity-50"} />
                        {l.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </Property>

            {card && (card.parent_id || showParent) && (
              <CardParent
                boardId={boardId}
                card={card}
                columns={columns}
                onOpenCard={onOpenCard}
                onSaved={onSaved}
              />
            )}

            {card && (
              <CardReminders
                key={showReminders ? "asked" : "quiet"}
                card={card}
                due={editorDueOf(dates)}
                hideEmpty={!showReminders}
                startAdding={showReminders}
              />
            )}

            {/* What a card can have that this one doesn't yet. */}
            {card && (!(card.parent_id || showParent) || !showReminders) && (
              <div className="flex flex-wrap gap-1 px-1 pt-1">
                {!(card.parent_id || showParent) && (
                  <AddChip icon={<CornerLeftUp className="h-3.5 w-3.5" aria-hidden />} onClick={() => setShowParent(true)}>
                    Parent
                  </AddChip>
                )}
                {!showReminders && (
                  <AddChip icon={<Bell className="h-3.5 w-3.5" aria-hidden />} onClick={() => setShowReminders(true)}>
                    Reminder
                  </AddChip>
                )}
              </div>
            )}
          </div>

          {card && (
            <CardSubtasks
              boardId={boardId}
              card={card}
              columns={columns}
              currentWeek={currentWeek}
              onOpenCard={onOpenCard}
              onNewSubtask={onNewSubtask}
              onSaved={onSaved}
            />
          )}

        </div>

        <footer
          className={cn(
            "flex shrink-0 items-center gap-2 border-t border-border px-4 pt-2 md:px-6",
            inSheet ? "pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-2" : "pb-2",
          )}
        >
          {card && card.created_at ? (
            <p className="mr-auto min-w-0 truncate font-mono text-[10px] uppercase tabular-nums tracking-[0.18em] text-muted-foreground">
              <span className="hidden sm:inline">Created {short(card.created_at)} · </span>
              <span title={`Created ${ago(card.created_at)}`}>Edited {short(card.updated_at)}</span>
            </p>
          ) : (
            <span className="mr-auto" />
          )}
          {/* Changes save as they're made: this says where that stands. */}
          <p className="shrink-0 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground" aria-live="polite">
            {saveMutation.isPending ? "Saving…" : saveMutation.isSuccess ? "Saved" : ""}
          </p>
        </footer>
      </>
  );

  if (inSheet) {
    return (
      <CardSheet
        open={card !== null && sheet.open}
        onDismiss={sheet.close}
        title="Edit card"
        description={status}
        onKeyDown={onKeyDown}
        // As tall as the card needs, up to most of the screen; on a wider
        // screen pinned near the top, so it grows down and never jumps as
        // its content changes.
        className="max-h-[92dvh] sm:top-[7dvh] sm:max-h-[86dvh] sm:w-[min(720px,calc(100vw-3rem))] sm:translate-y-0"
      >
        {panel}
      </CardSheet>
    );
  }
  return (
    <Sheet open={card !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" className="flex w-full flex-col gap-0 sm:max-w-2xl" onKeyDown={onKeyDown}>
        <SheetTitle className="sr-only">Edit card</SheetTitle>
        <SheetDescription className="sr-only">{status}</SheetDescription>
        {panel}
      </SheetContent>
    </Sheet>
  );
}

// Property is one row of the card's properties: an icon, its name (on
// wider screens; phones go by the icon), and its control.
function Property({
  icon,
  label,
  htmlFor,
  children,
}: {
  icon: ReactNode;
  label: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  const name = "text-xs font-normal text-muted-foreground";
  return (
    <div className="grid grid-cols-[1.5rem_minmax(0,1fr)] items-start gap-x-1 px-2 md:grid-cols-[1.5rem_5rem_minmax(0,1fr)]">
      <span className="flex h-11 items-center justify-center text-muted-foreground md:h-9" title={label}>
        {icon}
      </span>
      {htmlFor ? (
        <Label htmlFor={htmlFor} className={cn("sr-only md:not-sr-only md:flex md:h-9 md:items-center", name)}>
          {label}
        </Label>
      ) : (
        <span aria-hidden className={cn("hidden md:flex md:h-9 md:items-center", name)}>
          {label}
        </span>
      )}
      <div className="grid min-w-0 gap-1 py-0.5">{children}</div>
    </div>
  );
}

// ago is how long ago a time was, for the properties' footer.
const ago = (at: string) => timeAgo(at, new Date()) || "—";
const short = (at: string) => {
  const t = timeAgo(at, new Date(), true);
  return t ? `${t} ago` : "—";
};

// CardReminders is the card's reminders: those on it, "remind me at due",
// and adding one. It sits apart from the card's Save, which it doesn't wait
// for. With a due, its one Add reminder offers times before the due (as a
// calendar's event notifications), on the due as the editor shows it even
// before Save, or another time or a repeating reminder.
function CardReminders({
  card,
  due,
  hideEmpty,
  startAdding,
}: {
  card: KanbanCard;
  due: EditorDue | null;
  hideEmpty?: boolean;
  // Asked for from "+ Reminder": with no due to count back from, the form
  // opens at once rather than behind a second tap.
  startAdding?: boolean;
}) {
  const queryClient = useQueryClient();
  const outbox = useOutbox();
  const queue = useRemindersQueue();
  const [adding, setAdding] = useState(!!startAdding && !due);
  // The custom "before the due" row, while it's open.
  const [custom, setCustom] = useState(false);
  // The "pick a date and time" row, while it's open.
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState("");
  const headingId = useId();
  const remindersQuery = useQuery({
    queryKey: ["kanban", "reminders", "card", card.id],
    queryFn: () => fetchKanbanReminders(card.id),
  });
  const timezoneQuery = useUserTimezone();
  // Every reminders list, the reminders page's included.
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["kanban", "reminders"] });

  const beforeDueMutation = useMutation({
    mutationFn: (at: string) => queue.create({ message: "", schedule: { kind: "once", at }, card }),
    onMutate: () => setError(""),
    onSuccess: () => {
      setCustom(false);
      setPicking(false);
      refresh();
    },
    onError: (err) => setError(kanbanErrorText(err, "Couldn't add the reminder")),
  });
  const zone = timezoneQuery.data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  // addBeforeDue adds a one-off on the card offset before the due as the
  // editor shows it, unless that moment has passed.
  const addBeforeDue = (offset: DueOffset) => {
    const at = due && reminderAt(due, offset);
    if (!at) return;
    if (at <= wallNowIn(new Date(), zone)) {
      setError(`“${describeOffset(offset)}” has already passed. Pick another, or move the due.`);
      return;
    }
    beforeDueMutation.mutate(at);
  };
  const detachMutation = useMutation({
    mutationFn: (reminder: KanbanReminder) => queue.edit(reminder, { card_id: null }),
    onMutate: () => setError(""),
    onSuccess: refresh,
    onError: (err) => setError(kanbanErrorText(err, "Couldn't detach the reminder")),
  });
  const year = new Date().getFullYear();
  const reminders = withQueuedReminders(remindersQuery.data, outbox.items, card.id) ?? [];

  const idle = !adding && !custom && !picking;
  const summary = remindersQuery.isLoading
    ? "Loading…"
    : reminders.length === 0
      ? "None"
      : `${reminders.length} on this card`;
  // The whole row adds one: with a due, it opens the times before it.
  const addButton = (
    <button
      type="button"
      aria-label="Add reminder"
      title="Add a reminder. Reminders on a card stay quiet while it's Done or archived."
      className={rowButton}
      disabled={beforeDueMutation.isPending}
      onClick={due ? undefined : () => setAdding(true)}
    >
      <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{summary}</span>
      <BellPlus className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );

  // No reminders, none being added: the row waits to be asked for.
  if (hideEmpty && idle && (remindersQuery.isLoading || reminders.length === 0)) return null;
  return (
    <section aria-labelledby={headingId}>
      <Property
        icon={<Bell className="h-4 w-4" aria-hidden />}
        label="Reminders"
      >
        <span id={headingId} className="sr-only">
          Reminders
        </span>
        <div className="flex min-h-11 items-center gap-1 md:min-h-8">
          {!idle && <p className="min-w-0 flex-1 truncate px-2 text-xs text-muted-foreground">{summary}</p>}
          {idle &&
            (due ? (
              <DueReminderMenu
                due={due}
                onPick={addBeforeDue}
                onCustom={() => {
                  setError("");
                  setCustom(true);
                }}
                onPickTime={() => {
                  setError("");
                  setPicking(true);
                }}
                onOther={() => setAdding(true)}
              >
                {addButton}
              </DueReminderMenu>
            ) : (
              addButton
            ))}
        </div>
        {reminders.length > 0 && (
          <ul className="grid gap-0.5 pb-1">
            {reminders.map((r) => (
              <li key={r.id} className="flex items-center gap-1 rounded-md pl-2 hover:bg-muted/40">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs">{r.message || card.title}</p>
                  <p className="truncate font-mono text-[10px] uppercase tabular-nums tracking-[0.14em] text-muted-foreground">
                    {describeSchedule(r.schedule)} · {reminderStatus(r, year).text}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Detach"
                  title="Detach from this card"
                  className="h-11 w-11 shrink-0 text-muted-foreground hover:text-foreground md:h-8 md:w-8"
                  disabled={detachMutation.isPending}
                  onClick={() => detachMutation.mutate(r)}
                >
                  <Unlink className="h-3.5 w-3.5" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {due && picking && (
          <PickTimeForm
            due={due}
            pending={beforeDueMutation.isPending}
            onAdd={addBeforeDue}
            onCancel={() => {
              setPicking(false);
              setError("");
            }}
          />
        )}
        {due && custom && (
          <CustomOffsetForm
            due={due}
            pending={beforeDueMutation.isPending}
            onAdd={addBeforeDue}
            onCancel={() => {
              setCustom(false);
              setError("");
            }}
          />
        )}
        {error && <p className="px-2 pb-1 text-xs text-destructive">{error}</p>}
        {adding && (
          <div className="pb-2">
            <ReminderForm
              timezone={timezoneQuery.data?.timezone}
              submitLabel="Add"
              secondary
              messageLabel="Message (the card's title if empty)"
              onCancel={() => setAdding(false)}
              onSaved={() => {
                setAdding(false);
                refresh();
              }}
              save={(message, schedule) => queue.create({ message, schedule, card })}
            />
          </div>
        )}
      </Property>
    </section>
  );
}

// useBoardCards is every unarchived card of the board, every week's and the
// Backlog's on a weekly board, for picking a card to link: the same cache
// the board's Calendar view reads.
function useBoardCards(boardId: string) {
  return useQuery({
    queryKey: ["kanban", "board", boardId, "cards"],
    queryFn: () => fetchKanbanCards(boardId),
  });
}

// asCard is a subtask as a card to write to: the board's copy when it has
// one, else enough of one for the write's path and replay.
function asCard(sub: KanbanSubtask, parent: KanbanCard, cards: KanbanCard[] | undefined): KanbanCard {
  return (
    cards?.find((k) => k.id === sub.id) ?? {
      ...parent,
      id: sub.id,
      title: sub.title,
      status: sub.status,
      column_id: sub.column_id,
      parent_id: parent.id,
      parent: { id: parent.id, title: parent.title },
      subtasks: undefined,
    }
  );
}

// CardParent is the card a subtask sits under (coreban#72): a link to it
// and a way out from under it, or, for a plain card, a pick of the board's
// cards to put it under: any but its own subtasks, which would be a cycle
// (coreban#73), In progress first.
function CardParent({
  boardId,
  card,
  columns,
  onOpenCard,
  onSaved,
}: {
  boardId: string;
  card: KanbanCard;
  columns: KanbanColumn[];
  onOpenCard?: (id: string) => void;
  onSaved: () => void;
}) {
  const queue = useKanbanQueue(boardId, columns);
  const [error, setError] = useState("");
  const cards = useBoardCards(boardId);
  const link = useMutation({
    mutationFn: (parent: string | null) => queue.editCard(card, { parent_id: parent }),
    onMutate: () => setError(""),
    onSuccess: onSaved,
    onError: (err) => setError(kanbanErrorText(err, "Couldn't change this card's parent")),
  });
  const parents = parentOptions(card, cards.data ?? []);
  const parent = card.parent_id ? (card.parent ?? { id: card.parent_id, title: "" }) : null;

  return (
    <Property icon={<CornerLeftUp className="h-4 w-4" aria-hidden />} label="Parent">
      {parent ? (
        // The row opens the parent; its one icon takes the card out.
        <div className="flex min-h-11 items-center gap-1 md:min-h-8">
          <button
            type="button"
            onClick={() => onOpenCard?.(parent.id)}
            disabled={!onOpenCard}
            className={cn(rowButton, "text-sm")}
            title="Open the parent card"
          >
            <span className="min-w-0 flex-1 truncate">{parent.title || "Parent card"}</span>
            {parent.archived && <span className="shrink-0 text-xs text-muted-foreground">Archived</span>}
          </button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Remove from parent"
            title="No longer a subtask"
            className="h-11 w-11 shrink-0 text-muted-foreground hover:text-foreground md:h-8 md:w-8"
            disabled={link.isPending}
            onClick={() => link.mutate(null)}
          >
            <Unlink className="h-3.5 w-3.5" aria-hidden />
          </Button>
        </div>
      ) : (
        // The whole row picks the card to put this one under.
        <CardPicker
          label="Subtask of"
          cards={parents}
          loading={cards.isLoading}
          empty="No other card on this board can be its parent."
          onPick={(k) => link.mutate(k.id)}
        >
          <button
            type="button"
            aria-label="Make a subtask of another card"
            title="Make it a subtask of another card"
            disabled={link.isPending}
            className={cn(rowButton, "min-h-11 md:min-h-8")}
          >
            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">None</span>
            <Plus className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
          </button>
        </CardPicker>
      )}
      {error && <p className="px-2 pb-1 text-xs text-destructive">{error}</p>}
    </Property>
  );
}

// rowButton is a property row's whole width as one button: hover lights
// the row, as a tracker's property rows do.
const rowButton =
  "flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-default disabled:hover:bg-transparent md:min-h-8";

// CardPicker is a menu of the board's cards, In progress first, opened by
// its child.
function CardPicker({
  label,
  cards,
  loading,
  empty,
  onPick,
  children,
}: {
  label: string;
  cards: KanbanCard[];
  loading: boolean;
  empty: string;
  onPick: (card: KanbanCard) => void;
  children: ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-80 w-72 overflow-y-auto">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{label}</DropdownMenuLabel>
        {loading ? (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">Loading…</p>
        ) : cards.length === 0 ? (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">{empty}</p>
        ) : (
          cards.map((k) => (
            <DropdownMenuItem key={k.id} className="min-h-11 gap-2.5 md:min-h-8" onSelect={() => onPick(k)}>
              <StatusIcon status={k.status} />
              <span className="truncate">{k.title}</span>
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// CardSubtasks is a card's subtasks (coreban#72), like a tracker's
// sub-issues, as a tree (coreban#73): how far its own have got; each
// subtask with where it stands, opening as a card of its own, folding away
// its own subtasks, and taking a new one under it; a new subtask by its
// title, or in New card with everything a card has; and a card of the
// board put under this one.
function CardSubtasks({
  boardId,
  card,
  columns,
  currentWeek,
  onOpenCard,
  onNewSubtask,
  onSaved,
}: {
  boardId: string;
  card: KanbanCard;
  columns: KanbanColumn[];
  currentWeek?: string;
  onOpenCard?: (id: string) => void;
  onNewSubtask?: (parent: KanbanCard) => void;
  onSaved: () => void;
}) {
  const queue = useKanbanQueue(boardId, columns);
  const cards = useBoardCards(boardId);
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  // Subtasks folded shut, and the one taking a new subtask under it.
  const [folded, setFolded] = useState<Set<string>>(() => new Set());
  const [addingUnder, setAddingUnder] = useState<string | null>(null);
  const headingId = useId();
  const subtasks = card.subtasks ?? [];
  const { done, inProgress, total } = progress(subtasks);
  // A new subtask starts in the board's first Todo column.
  const startColumn = columns.find((c) => c.status === "todo") ?? columns[0];
  // On a weekly board it joins its parent's week, or the current one for a
  // parent left in a week that has ended.
  const weekOf = (parent: KanbanCard) =>
    currentWeek && parent.week !== undefined && !isPastWeek(parent.week, currentWeek) ? parent.week : undefined;

  const add = useMutation({
    mutationFn: ({ parent, title }: { parent: KanbanCard; title: string }) =>
      queue.createCard(startColumn!.id, title, undefined, weekOf(parent), parent),
    onMutate: () => setError(""),
    onSuccess: onSaved,
    onError: (err, { title }) => setError(`${kanbanErrorText(err, "Couldn't add the subtask")}: “${title}”`),
  });
  // A subtask's status, from its row: it moves to the bottom of the column
  // picked, as the editor's Column field moves a card (coregateway#185).
  const setStatus = useMutation({
    mutationFn: ({ sub, columnId }: { sub: KanbanSubtask; columnId: string }) =>
      queue.moveCard(sub.id, columnId, Number.MAX_SAFE_INTEGER),
    onMutate: () => setError(""),
    onSuccess: onSaved,
    onError: (err, { sub }) => setError(`${kanbanErrorText(err, "Couldn't move the subtask")}: “${sub.title}”`),
  });
  const link = useMutation({
    mutationFn: ({ sub, parent }: { sub: KanbanCard; parent: string | null }) =>
      queue.editCard(sub, { parent_id: parent }),
    onMutate: () => setError(""),
    onSuccess: onSaved,
    onError: (err) => setError(kanbanErrorText(err, "Couldn't change the subtasks")),
  });
  const linkable = subtaskOptions(card, cards.data ?? []);
  // The field clears at once, so the next title can follow while the last
  // one sends.
  const submit = () => {
    const t = title.trim();
    if (!t || !startColumn) return;
    setTitle("");
    add.mutate({ parent: card, title: t });
  };
  const toggle = (id: string) =>
    setFolded((f) => {
      const next = new Set(f);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const row = (s: KanbanSubtask, depth: number, parentId: string): ReactNode => {
    const children = s.subtasks ?? [];
    const open = !folded.has(s.id);
    const sub = asCard(s, parentId === card.id ? card : { ...card, id: parentId }, cards.data);
    return (
      <li key={s.id}>
        <div
          className="group flex items-center gap-1 pr-1"
          // Each level steps in, less on a phone so deep trees still fit.
          style={{ paddingLeft: `calc(${depth} * var(--subtask-indent) + 0.25rem)` }}
        >
          {children.length > 0 ? (
            <button
              type="button"
              aria-expanded={open}
              aria-label={`${open ? "Fold" : "Unfold"} the subtasks of ${s.title}`}
              onClick={() => toggle(s.id)}
              className="flex h-11 w-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/50 hover:text-foreground md:h-9 md:w-6"
            >
              <ChevronRight className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-90")} aria-hidden />
            </button>
          ) : (
            <span className="w-8 shrink-0 md:w-6" aria-hidden />
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                aria-label={`Status of ${s.title}: ${statusLabel[s.status]}. Change it`}
                title={`${statusLabel[s.status]}: change the status`}
                className="-mx-1.5 flex h-11 w-8 shrink-0 items-center justify-center rounded-md hover:bg-muted/50 md:-mx-1 md:h-8 md:w-6"
              >
                <StatusIcon status={s.status} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-80 w-56 overflow-y-auto">
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Move to</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={s.column_id}
                onValueChange={(columnId) => columnId !== s.column_id && setStatus.mutate({ sub: s, columnId })}
              >
                {columns.map((c) => (
                  <DropdownMenuRadioItem key={c.id} value={c.id} className="min-h-11 gap-2.5 md:min-h-8">
                    <StatusIcon status={c.status} />
                    <span className="truncate">{c.name}</span>
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          {onOpenCard ? (
            <button
              type="button"
              onClick={() => onOpenCard(s.id)}
              className={cn(
                "min-h-11 min-w-0 flex-1 truncate rounded-md px-2 text-left text-sm hover:bg-muted/50 md:min-h-9",
                s.status === "done" && "text-muted-foreground line-through",
              )}
              title={`${statusLabel[s.status]}: open this subtask`}
            >
              {s.title}
            </button>
          ) : (
            <p
              className={cn(
                "min-w-0 flex-1 truncate px-2 py-2 text-sm",
                s.status === "done" && "text-muted-foreground line-through",
              )}
            >
              {s.title}
            </p>
          )}
          {children.length > 0 && (
            <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
              {progress(children).done}/{children.length}
            </span>
          )}
          {/* On a pointer device they show on hover; a phone always has them. */}
          <span className="flex shrink-0 items-center md:opacity-0 md:transition-opacity md:group-focus-within:opacity-100 md:group-hover:opacity-100">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Add a subtask under ${s.title}`}
              title="Add a subtask under this one"
              className="h-11 w-11 text-muted-foreground hover:text-foreground md:h-8 md:w-8"
              onClick={() => {
                setAddingUnder(s.id);
                setFolded((f) => {
                  const next = new Set(f);
                  next.delete(s.id);
                  return next;
                });
              }}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Remove ${s.title} from the subtasks`}
              title="No longer a subtask (the card stays)"
              className="h-11 w-11 text-muted-foreground hover:text-foreground md:h-8 md:w-8"
              disabled={link.isPending}
              onClick={() => link.mutate({ sub, parent: null })}
            >
              <Unlink className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </span>
        </div>
        {((open && children.length > 0) || addingUnder === s.id) && (
          // A line down from the subtask's fold arrow, beside its own
          // subtasks, shows at a glance whose they are.
          <div className="relative grid grid-cols-[minmax(0,1fr)]">
            <span
              aria-hidden
              className="pointer-events-none absolute bottom-2 top-0 w-px bg-muted-foreground/30"
              style={{ left: `calc(${depth} * var(--subtask-indent) + 0.25rem + var(--subtask-fold) / 2)` }}
            />
            {open && children.length > 0 && (
              <ul className="grid grid-cols-[minmax(0,1fr)]">{children.map((c) => row(c, depth + 1, s.id))}</ul>
            )}
            {/* Below its subtasks, where a new one lands: oldest first. */}
            {addingUnder === s.id && (
              <SubtaskInput
                depth={depth + 1}
                label={`New subtask under ${s.title}`}
                onAdd={(t) => add.mutate({ parent: asCard(s, card, cards.data), title: t })}
                onCancel={() => setAddingUnder(null)}
              />
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <section aria-labelledby={headingId} className="grid grid-cols-[minmax(0,1fr)] gap-1.5 [--subtask-fold:2rem] [--subtask-indent:0.875rem] md:[--subtask-fold:1.5rem] md:[--subtask-indent:1.25rem]">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <ListChecks className="h-4 w-4" aria-hidden />
        <h3 id={headingId} className="font-normal">
          Subtasks
        </h3>
        {total > 0 && (
          <>
            <span className="font-mono tabular-nums">
              {done}/{total}
            </span>
            <ProgressBar done={done} inProgress={inProgress} total={total} className="max-w-32" />
          </>
        )}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] rounded-lg border border-border bg-muted/15">
        {total > 0 && <ul className="grid grid-cols-[minmax(0,1fr)] border-b border-border py-0.5">{subtasks.map((s) => row(s, 0, card.id))}</ul>}
        <form
          className="flex flex-wrap items-center gap-x-1 pl-3 pr-1"
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            submit();
          }}
        >
          <Plus className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            enterKeyHint="enter"
            placeholder="Add a subtask…"
            aria-label="New subtask"
            className="min-h-11 min-w-0 flex-1 basis-40 border-transparent bg-transparent px-2 text-sm shadow-none focus-visible:border-transparent focus-visible:ring-0 dark:bg-transparent md:min-h-9"
          />
          {title.trim() ? (
            <Button type="submit" variant="ghost" className="min-h-11 shrink-0 px-2 text-xs md:min-h-8">
              Add
            </Button>
          ) : (
            <span className="ml-auto flex shrink-0 items-center">
              {onNewSubtask && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="New card as a subtask"
                  title="New card under this one, with its description, date, labels and reminders"
                  className="h-11 w-11 text-muted-foreground hover:text-foreground md:h-8 md:w-8"
                  onClick={() => onNewSubtask(card)}
                >
                  <SquarePen className="h-3.5 w-3.5" aria-hidden />
                </Button>
              )}
              <CardPicker
                label="Put under this card"
                cards={linkable}
                loading={cards.isLoading}
                empty="No card on this board can be one."
                onPick={(k) => link.mutate({ sub: k, parent: card.id })}
              >
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Link a card as a subtask"
                  title="Put a card of this board under this one"
                  disabled={link.isPending}
                  className="h-11 w-11 text-muted-foreground hover:text-foreground md:h-8 md:w-8"
                >
                  <Link2 className="h-3.5 w-3.5" aria-hidden />
                </Button>
              </CardPicker>
            </span>
          )}
        </form>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </section>
  );
}

// SubtaskInput takes new subtasks' titles under one of the tree's
// subtasks: Enter (a phone keyboard's too) or its add button adds one and
// clears for the next; Escape, its close button, or leaving it empty puts
// it away. It is a form, so a phone's Enter submits even while its
// keyboard is still composing the last word.
function SubtaskInput({
  depth,
  label,
  onAdd,
  onCancel,
}: {
  depth: number;
  label: string;
  onAdd: (title: string) => void;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState("");
  const ref = useRef<HTMLFormElement>(null);
  const field = useRef<HTMLInputElement>(null);
  return (
    <form
      ref={ref}
      className="flex items-center gap-1 py-0.5 pr-1"
      style={{ paddingLeft: `calc(${depth} * var(--subtask-indent) + 0.25rem + 2rem)` }}
      onSubmit={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const t = title.trim();
        if (!t) return;
        onAdd(t);
        setTitle("");
        // Back to the field for the next one: the add button, emptied, is
        // disabled and would drop the focus out of the form.
        field.current?.focus();
      }}
      // Leaving the form empty, not just its field for its buttons.
      onBlur={(e) => {
        if (!title.trim() && !ref.current?.contains(e.relatedTarget as Node | null)) onCancel();
      }}
    >
      <Input
        ref={field}
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onCancel();
          }
        }}
        enterKeyHint="enter"
        placeholder="Subtask title"
        aria-label={label}
        className="min-h-11 min-w-0 flex-1 text-sm md:min-h-8"
      />
      <Button
        type="submit"
        variant="ghost"
        size="icon"
        aria-label="Add the subtask"
        title="Add (Enter)"
        disabled={!title.trim()}
        className="h-11 w-11 shrink-0 text-muted-foreground hover:text-foreground md:h-8 md:w-8"
      >
        <Check className="h-3.5 w-3.5" aria-hidden />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Stop adding subtasks here"
        title="Done (Escape)"
        className="h-11 w-11 shrink-0 text-muted-foreground hover:text-foreground md:h-8 md:w-8"
        onClick={onCancel}
      >
        <X className="h-3.5 w-3.5" aria-hidden />
      </Button>
    </form>
  );
}

// AddChip adds a property the card doesn't have yet.
function AddChip({ icon, onClick, children }: { icon: ReactNode; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-2.5 text-xs text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground md:min-h-7"
    >
      <Plus className="h-3 w-3" aria-hidden />
      {icon}
      {children}
    </button>
  );
}

// Description reads as the note it is, Markdown rendered as the Feed and
// Peek show it (links and emails underlined), folded past a few lines; a
// tap writes in it with the live Markdown editor Pages use, and ✓, leaving
// it or Ctrl+Enter saves while ✗ puts back what was there.
const FOLD_PX = 240;
function Description({
  id,
  value,
  onChange,
  onDone,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  onDone: () => void;
}) {
  const [editing, setEditing] = useState(false);
  // The text as it was when editing began, for ✗ to put back.
  const before = useRef(value);
  // Set while ✓ or ✗ closes the box, so its blur doesn't act twice.
  const closing = useRef(false);
  // Whether a pointer is down: a blur it causes waits for its click.
  const pointerDown = useRef(false);
  useEffect(() => {
    const down = () => (pointerDown.current = true);
    const up = () => setTimeout(() => (pointerDown.current = false));
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
    };
  }, []);
  // A long description folds; whether it is long is measured, not guessed.
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const shown = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = shown.current;
    if (!el) return;
    const measure = () => setLong(el.scrollHeight > FOLD_PX + 48);
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  }, [editing, value]);

  const start = () => {
    if (!editing) before.current = value;
    setEditing(true);
  };
  // Focus goes in a frame after the editor appears: the text it replaces
  // held the focus, and the sheet's focus trap takes it back to the sheet
  // as that text leaves, which would blur an editor focused at once.
  const editor = useRef<MarkdownEditorHandle>(null);
  useEffect(() => {
    if (!editing) return;
    const f = requestAnimationFrame(() => {
      if (!document.activeElement?.closest(".cm-editor")) editor.current?.focus();
    });
    return () => cancelAnimationFrame(f);
  }, [editing]);
  const close = (keep: boolean) => {
    closing.current = true;
    if (keep) onDone();
    else onChange(before.current);
    setEditing(false);
  };
  // The buttons leave the focus in the editor, so pressing one doesn't blur
  // it (and save) before its click says which it is.
  const hold = (e: React.PointerEvent | React.MouseEvent) => e.preventDefault();

  if (editing || value.trim() === "") {
    return (
      <div onFocus={start}>
        <Label htmlFor={id} className="sr-only">
          Description
        </Label>
        <MarkdownEditor
          ref={editor}
          value={value}
          onChange={onChange}
          label="Description"
          placeholder="Add a description… Markdown works."
          className={cn(
            "-mx-2 w-[calc(100%+1rem)] max-w-[calc(100%+1rem)] border-transparent bg-transparent px-2 py-1.5 text-[13px] shadow-none hover:border-border dark:bg-transparent md:text-[13px]",
            "[&_.cm-content]:leading-relaxed",
          )}
          contentClassName={editing ? "min-h-24 max-h-[50vh] overflow-auto" : "min-h-8"}
          onKey={(e) => {
            if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) {
              e.preventDefault();
              e.stopPropagation();
              (document.activeElement as HTMLElement | null)?.blur();
              return true;
            }
            return false;
          }}
          onBlur={() => {
            if (closing.current) {
              closing.current = false;
              return;
            }
            if (!editing) return;
            onDone();
            // Left by a click: the editor gives way to the rendered text
            // once that click has landed, so what was clicked doesn't move
            // out from under the pointer as the box shrinks.
            if (pointerDown.current) window.addEventListener("click", () => setEditing(false), { once: true });
            else setEditing(false);
          }}
        />
        {editing && (
          <div className="-mr-2 mt-1 flex justify-end gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Discard description changes"
              title="Discard changes"
              className="h-11 w-11 text-muted-foreground hover:text-foreground md:h-8 md:w-8"
              onPointerDown={hold}
              onMouseDown={hold}
              onClick={() => close(false)}
            >
              <X className="h-4 w-4" aria-hidden />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Save description"
              title="Save (Ctrl+Enter)"
              className="h-11 w-11 text-primary hover:text-primary md:h-8 md:w-8"
              onPointerDown={hold}
              onMouseDown={hold}
              onClick={() => close(true)}
            >
              <Check className="h-4 w-4" aria-hidden />
            </Button>
          </div>
        )}
      </div>
    );
  }
  const folded = long && !open;
  return (
    <div>
      <div
        ref={shown}
        role="button"
        tabIndex={0}
        aria-label="Description. Edit"
        onClick={(e) => {
          // A link in it opens, not the editor.
          if ((e.target as HTMLElement).closest("a")) return;
          start();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            start();
          }
        }}
        style={folded ? { maxHeight: FOLD_PX } : undefined}
        // The sheet scrolls, not a box of its own, which a short sheet
        // would squeeze to nothing.
        className={cn(
          "relative -mx-2 cursor-text overflow-hidden rounded-md px-2 py-1.5 hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          folded && "[mask-image:linear-gradient(to_bottom,black_70%,transparent)]",
        )}
      >
        <NoteMarkdown text={value} className="text-[13px] leading-relaxed text-foreground/90" />
      </div>
      {long && (
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
          className="-ml-1 mt-0.5 inline-flex min-h-11 items-center gap-1 rounded-md px-1 text-xs font-medium text-muted-foreground hover:text-foreground md:min-h-7"
        >
          <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} aria-hidden />
          {open ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}
