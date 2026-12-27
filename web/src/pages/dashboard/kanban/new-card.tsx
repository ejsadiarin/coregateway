import { useId, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellPlus, Check, ChevronRight, CornerLeftUp, LayoutTemplate, Tag, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DialogTitle } from "@/components/ui/dialog";
import { useSheetClose } from "@/components/budget/ledger/use-sheet-close";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuLabel,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { feedKey } from "@/lib/feed";
import { fetchKanbanCards, kanbanErrorText, type FeedNote } from "@/lib/kanban";
import { columnOption, newCardColumn } from "@/lib/kanban-columns";
import { cn } from "@/lib/utils";
import { weekLabel } from "@/lib/weeks";
import type { KanbanCard, KanbanColumn, KanbanLabel } from "@/types/kanban";
import { CardSheet } from "./card-sheet";
import { LabelDot, StatusIcon } from "./kanban-ui";
import { Kbd } from "@/components/ui/kbd";
import { applyTemplate, useBoardTemplates } from "./template-logic";
import { TemplateSummary } from "./templates";
import { byStatus } from "./subtask-logic";
import { useKanbanQueue } from "./use-kanban-queue";
import { useRemindersQueue } from "./use-reminders-queue";
import { CustomOffsetForm, DueReminderMenu, PickTimeForm } from "./due-reminder-menu";
import { dueOf, editorDueOf, type CardDates } from "@/lib/card-dates";
import {
  defaultReminders,
  describeOffset,
  fits,
  fittingReminders,
  maxNewCardReminders,
  reminderAt,
  sameOffset,
  type DueOffset,
  type EditorDue,
} from "@/lib/due-reminders";
import { todayIn, wallNowIn } from "@/lib/kanban-schedule";
import { CardDatesField } from "./card-dates";
import { useUserTimezone } from "@/hooks/use-user-timezone";

// NewCardDialog is the board's one create action, a composer: a title, an
// optional description, and the column the card starts in (the one whose +
// opened it, else the first Todo column). With Create more on, it stays open
// for the next card.
export function NewCardDialog({
  boardId,
  boardName,
  week,
  state,
  columns,
  labels,
  onClose,
  onCreated,
}: {
  boardId: string;
  boardName?: string;
  labels: KanbanLabel[];
  // On a weekly board, the week shown: a new card is planned into it.
  week?: string;
  // parentId opens it as a new subtask of that card, in week (the parent's)
  // in place of the week shown.
  state: { columnId?: string; parentId?: string; week?: string | null } | null;
  columns: KanbanColumn[];
  onClose: () => void;
  // keepOpen: Create more was on, so the composer stays for another card.
  onCreated: (card: KanbanCard, keepOpen: boolean) => void;
}) {
  return (
    state && (
      <NewCardSheet
        description="A title, and if you like a description, a date (a day, a time, or a range of days) with up to five reminders before it, labels, and a parent card to make it a subtask of."
        onClose={onClose}
      >
        {(cancel, finish) => (
          <NewCardForm
            boardId={boardId}
            // A card made on its board posts its note in the Feed too, as
            // one made from the Feed does.
            note="new"
            boardName={boardName}
            week={state.week !== undefined ? (state.week ?? undefined) : week}
            backlog={state.week === null}
            columns={columns}
            labels={labels}
            initialColumnId={state.columnId}
            initialParentId={state.parentId}
            onCancel={cancel}
            onCreated={(card, keepOpen) => (keepOpen ? onCreated(card, true) : finish(() => onCreated(card, false)))}
          />
        )}
      </NewCardSheet>
    )
  );
}

// NewCardSheet holds the New card composer in the sheet a card opens in
// (coregateway#161), so a new card looks as an open one does. The
// composer's Cancel, and finish once a card is made, play the sheet's exit
// before onClose, or then, run.
export function NewCardSheet({
  description,
  onClose,
  children,
}: {
  description: string;
  onClose: () => void;
  children: (cancel: () => void, finish: (then: () => void) => void) => ReactNode;
}) {
  const after = useRef(onClose);
  const sheet = useSheetClose(() => after.current());
  const finish = (then: () => void) => {
    after.current = then;
    sheet.close();
  };
  return (
    <CardSheet open={sheet.open} onDismiss={() => finish(onClose)} description={description} className="max-h-[92dvh] sm:max-h-[85dvh]">
      {/* The composer scrolls inside the sheet, never the sheet itself:
          vaul hangs a block twice the sheet's height below it (to fill the
          gap when it's dragged up), which a scrolling sheet would scroll
          into, leaving it blank. */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children(() => finish(onClose), finish)}</div>
    </CardSheet>
  );
}

// NewCardForm is the composer itself, inside a sheet: the board's own, and
// the Feed's, which adds a board picker and links the card to a note.
export function NewCardForm({
  boardId,
  boardName,
  week,
  columns,
  labels,
  initialColumnId,
  initialParentId,
  initialTitle = "",
  note,
  backlog = false,
  boardPicker,
  footnote,
  allowMore = true,
  onCancel,
  onCreated,
}: {
  boardId: string;
  boardName?: string;
  week?: string;
  columns: KanbanColumn[];
  labels: KanbanLabel[];
  initialColumnId?: string;
  // A card to make the new one a subtask of, picked to start with.
  initialParentId?: string;
  initialTitle?: string;
  // On a weekly board, the card goes into the Backlog rather than week.
  backlog?: boolean;
  // The Feed note the card is made from, or "new" for a note made with it.
  note?: FeedNote;
  // Shown first among the chips: the Feed's board picker.
  boardPicker?: ReactNode;
  // A line by the actions, such as what else the create does.
  footnote?: ReactNode;
  // Offers Create more, to stay open for another card.
  allowMore?: boolean;
  onCancel: () => void;
  onCreated: (card: KanbanCard, keepOpen: boolean) => void;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [description, setDescription] = useState("");
  const [chosenColumnId, setColumnId] = useState(initialColumnId ?? "");
  const [missingTitle, setMissingTitle] = useState(false);
  const [more, setMore] = useState(false);
  const [made, setMade] = useState("");
  // The card's due: none, a day (with a time), or a range (coreban#62).
  const [dates, setDatesState] = useState<CardDates | null>(null);
  // Reminders before the due, as a calendar event's notifications (at most
  // maxNewCardReminders); made on the card once it is. Until one is added or
  // removed by hand they are the defaults for the dates (defaultReminders),
  // or a picked template's (coregateway#230), and follow them; after, those
  // that no longer fit the dates go (a day's don't fit a timed due, nor the
  // reverse) and a picked date and time stays.
  const [reminders, setReminders] = useState<DueOffset[]>([]);
  const [ownReminders, setOwnReminders] = useState(false);
  const [templateReminders, setTemplateReminders] = useState<DueOffset[] | null>(null);
  const startingReminders = (due: EditorDue, from = templateReminders) => {
    const now = wallNowIn(new Date(), zone);
    return from ? fittingReminders(from, due, now) : defaultReminders(due, now);
  };
  const [customReminder, setCustomReminder] = useState(false);
  const [pickingTime, setPickingTime] = useState(false);
  const [reminderError, setReminderError] = useState("");
  const editorDue = editorDueOf(dates);
  const zone = useUserTimezone().data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const setDates = (next: CardDates | null) => {
    const nextDue = editorDueOf(next);
    // No date takes them all, and the defaults with them.
    if (!nextDue) {
      setReminders([]);
      setOwnReminders(false);
      setCustomReminder(false);
      setPickingTime(false);
    } else if (!ownReminders) {
      setReminders(startingReminders(nextDue));
    } else {
      setReminders((rs) => rs.filter((r) => fits(nextDue, r)));
    }
    if (next && !next.time !== !dates?.time) setCustomReminder(false);
    setDatesState(next);
  };
  const reminderQueue = useRemindersQueue();
  const pickReminder = (o: DueOffset) => {
    setReminderError("");
    setCustomReminder(false);
    setPickingTime(false);
    setOwnReminders(true);
    setReminders((rs) => (rs.some((r) => sameOffset(r, o)) || rs.length >= maxNewCardReminders ? rs : [...rs, o]));
  };
  const [chosen, setChosen] = useState<string[]>([]);
  // The card it is a subtask of (coreban#72), picked from the board's
  // cards. It stays picked through Create more,
  // so a card's subtasks can be added one after another.
  const [parentId, setParentId] = useState(initialParentId ?? "");
  const boardCards = useQuery({
    queryKey: ["kanban", "board", boardId, "cards"],
    queryFn: () => fetchKanbanCards(boardId),
  });
  // Any card can take a subtask (coreban#73), In progress first.
  const parents = byStatus(boardCards.data ?? []);
  // None once the Feed's picker moves to another board.
  const parent = parents.find((k) => k.id === parentId);
  // The board's card templates (coreban#58); picking one fills the composer.
  const templates = useBoardTemplates(boardId).data ?? [];
  const [template, setTemplate] = useState("");
  const pickTemplate = (t: (typeof templates)[number]) => {
    const next = applyTemplate(t, { title, description, labelIds: chosen });
    setTitle(next.title);
    setDescription(next.description);
    setChosen(next.labelIds.filter((l) => labels.some((b) => b.id === l)));
    // Its column, if the board still has it; its reminders in place of the
    // defaults, following the date until changed by hand.
    if (t.column_id && columns.some((c) => c.id === t.column_id)) setColumnId(t.column_id);
    if (t.reminders.length > 0) {
      setTemplateReminders(t.reminders);
      setOwnReminders(false);
      setCustomReminder(false);
      setPickingTime(false);
      setReminderError("");
      if (editorDue) setReminders(startingReminders(editorDue, t.reminders));
    }
    setTemplate(t.name);
    setMissingTitle(false);
    // Back to the title, the cursor after the template's start.
    requestAnimationFrame(() => {
      const el = titleRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(next.title.length, next.title.length);
    });
  };
  // The card was made but its details didn't save: say so, and don't offer
  // a Create that would make it again.
  const [detailsError, setDetailsError] = useState("");
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const columnId = newCardColumn(columns, chosenColumnId);
  const queue = useKanbanQueue(boardId, columns);
  const queryClient = useQueryClient();
  // A card made as a subtask posts no new note in the Feed: only cards
  // without a parent, when they're made. A card made from a Feed note
  // still links to it. Later edits leave the Feed as it is.
  const posts = parent && note === "new" ? undefined : note;
  const mutation = useMutation({
    mutationFn: async ({ title, description, kept }: { title: string; description: string; kept: DueOffset[] }) => {
      let card = await queue.createCard(columnId, title, posts, backlog ? null : week, parent);
      // The rest are edits on the card just made, each its own write (and
      // Outbox item offline), as if made in its editor.
      try {
        const due = dueOf(dates);
        if (description || due) {
          card = await queue.editCard(card, {
            ...(description && { description }),
            ...(due && { due }),
          });
        }
        for (const o of editorDue ? kept : []) {
          const at = reminderAt(editorDue!, o);
          if (at) await reminderQueue.create({ message: "", schedule: { kind: "once", at }, card });
        }
        for (const label of labels.filter((l) => chosen.includes(l.id))) {
          await queue.setCardLabel(card, label, true);
          card = { ...card, labels: [...card.labels, label] };
        }
        return { card, failed: null };
      } catch (err) {
        return { card, failed: err };
      }
    },
    onMutate: () => setDetailsError(""),
    onSuccess: ({ card, failed }) => {
      // The card's note is new in the Feed.
      if (posts) void queryClient.invalidateQueries({ queryKey: feedKey });
      onCreated(card, more || failed !== null);
      if (failed !== null) {
        setDetailsError(
          `Created “${card.title}”, but ${kanbanErrorText(failed, "its details didn't save").replace(/^./, (c) => c.toLowerCase())}. Open the card to finish it.`,
        );
      } else if (more) setMade(card.title);
      if (more || failed !== null) {
        setTitle("");
        setDescription("");
        setDatesState(null);
        setReminders([]);
        setOwnReminders(false);
        setTemplateReminders(null);
        setCustomReminder(false);
        setPickingTime(false);
        setChosen([]);
        setTemplate("");
        titleRef.current?.focus();
      }
    },
  });

  const create = () => {
    const t = title.trim();
    if (mutation.isPending || (parentId && boardCards.isLoading)) return;
    setMissingTitle(!t);
    // A reminder whose moment has already passed would never send. A
    // default that has passed while the form was open is just dropped.
    const now = wallNowIn(new Date(), zone);
    const isPast = (o: DueOffset) => !!editorDue && (reminderAt(editorDue, o) ?? "") <= now;
    const kept = ownReminders ? reminders : reminders.filter((o) => !isPast(o));
    const passed = kept.filter(isPast);
    if (passed.length > 0) {
      setReminderError(`“${describeOffset(passed[0])}” has already passed. Remove it, or move the due.`);
      return;
    }
    setReminderError("");
    if (t) mutation.mutate({ title: t, description: description.trim(), kept });
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        create();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          create();
        }
      }}
    >
      <div className="flex items-center gap-1.5 px-5 pt-2 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
        <span className="truncate">{boardName ?? "Board"}</span>
        <ChevronRight className="h-3 w-3 shrink-0" aria-hidden />
        <DialogTitle className="text-[10px] font-normal">New card</DialogTitle>
        {backlog ? (
          <span className="truncate normal-case tracking-normal">· Backlog</span>
        ) : (
          week && <span className="truncate normal-case tracking-normal">· {weekLabel(week)}</span>
        )}
      </div>

      <div className="grid gap-1 px-5 pb-3 pt-3">
        <Label htmlFor={`${id}-title`} className="sr-only">
          Title
        </Label>
        {/* One line that wraps: Enter creates, as in a single-line field. */}
        <Textarea
          ref={titleRef}
          id={`${id}-title`}
          rows={1}
          value={title}
          onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              create();
            }
          }}
          aria-invalid={missingTitle || undefined}
          placeholder="Card title"
          className="min-h-11 resize-none border-0 bg-transparent px-0 text-lg font-semibold shadow-none focus-visible:ring-0 dark:bg-transparent"
          autoFocus
        />
        {missingTitle && <p className="text-sm text-destructive">Give the card a title first.</p>}
        <Label htmlFor={`${id}-description`} className="sr-only">
          Description
        </Label>
        <Textarea
          id={`${id}-description`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Add a description… Markdown works."
          className="min-h-24 resize-none border-0 bg-transparent px-0 text-sm shadow-none focus-visible:ring-0 dark:bg-transparent"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 px-5 pb-4">
        {boardPicker}
        {templates.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className={cn(
                  "h-11 max-w-48 gap-1.5 rounded-full px-3 text-xs font-normal md:h-8",
                  template ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <LayoutTemplate className="h-3.5 w-3.5 shrink-0" aria-hidden />
                <span className="truncate">{template || "Template"}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-72">
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Start from a template</DropdownMenuLabel>
              {templates.map((t) => (
                <DropdownMenuItem key={t.id} className="min-h-11 items-start gap-2.5 py-2 md:min-h-8" onSelect={() => pickTemplate(t)}>
                  <LayoutTemplate className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="grid min-w-0 gap-1">
                    <span className="truncate text-sm">{t.name}</span>
                    <TemplateSummary template={t} columns={columns} />
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <Label htmlFor={`${id}-column`} className="sr-only">
          Column
        </Label>
        <Select value={columnId} onValueChange={setColumnId} disabled={columns.length === 0}>
          <SelectTrigger id={`${id}-column`} className="h-11 w-auto gap-2 rounded-full px-3 text-xs md:h-8">
            <SelectValue placeholder="Column" />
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

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              title={parent ? `Subtask of ${parent.title}` : "Make it a subtask of another card"}
              className={cn(
                "h-11 max-w-56 gap-1.5 rounded-full px-3 text-xs font-normal md:h-8",
                parent ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <CornerLeftUp className="h-3.5 w-3.5 shrink-0" aria-hidden />
              <span className="truncate">{parent ? parent.title : "Parent"}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="max-h-80 w-72 overflow-y-auto">
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Subtask of</DropdownMenuLabel>
            <DropdownMenuItem className="min-h-11 gap-2.5 md:min-h-8" onSelect={() => setParentId("")}>
              <Check className={cn("h-3.5 w-3.5 shrink-0", parent && "invisible")} aria-hidden />
              <span className="text-muted-foreground">No parent</span>
            </DropdownMenuItem>
            {boardCards.isLoading && <p className="px-2 py-1.5 text-xs text-muted-foreground">Loading…</p>}
            {parents.map((k) => (
              <DropdownMenuItem key={k.id} className="min-h-11 gap-2.5 md:min-h-8" onSelect={() => setParentId(k.id)}>
                <Check className={cn("h-3.5 w-3.5 shrink-0", k.id !== parent?.id && "invisible")} aria-hidden />
                <StatusIcon status={k.status} />
                <span className="truncate">{k.title}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {!dates && <CardDatesField value={null} onChange={setDates} today={todayIn(new Date(), zone)} />}

        {labels.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className="h-11 max-w-56 gap-1.5 rounded-full px-3 text-xs font-normal text-muted-foreground hover:text-foreground md:h-8"
              >
                <Tag className="h-3.5 w-3.5 shrink-0" aria-hidden />
                {chosen.length === 0 ? (
                  <span className="truncate">Labels</span>
                ) : (
                  <span className="flex min-w-0 items-center gap-1.5 truncate text-foreground">
                    {labels
                      .filter((l) => chosen.includes(l.id))
                      .map((l) => (
                        <span key={l.id} className="inline-flex min-w-0 items-center gap-1">
                          <LabelDot label={l} className="h-1.5 w-1.5" />
                          <span className="truncate">{l.name}</span>
                        </span>
                      ))}
                  </span>
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56">
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Labels</DropdownMenuLabel>
              {labels.map((l) => (
                <DropdownMenuCheckboxItem
                  key={l.id}
                  className="min-h-11 gap-2.5 pr-3 md:min-h-8"
                  checked={chosen.includes(l.id)}
                  onSelect={(e) => e.preventDefault()}
                  onCheckedChange={(on) => setChosen((c) => (on ? [...c, l.id] : c.filter((x) => x !== l.id)))}
                >
                  <LabelDot label={l} />
                  <span className="truncate">{l.name}</span>
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      {dates && (
        <CardDatesField
          value={dates}
          onChange={setDates}
          today={todayIn(new Date(), zone)}
          className="mx-5 mb-3 rounded-lg border border-border px-3 py-1.5"
        />
      )}

      {editorDue && (
        <div className="grid gap-2 px-5 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            {reminders.map((o) => (
              <span
                key={describeOffset(o)}
                className="inline-flex h-11 items-center gap-1 rounded-full border border-border pl-3 pr-1 text-xs md:h-8"
              >
                {describeOffset(o)}
                <button
                  type="button"
                  aria-label={`Remove “${describeOffset(o)}”`}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:text-foreground md:h-6 md:w-6"
                  onClick={() => {
                    setReminderError("");
                    setOwnReminders(true);
                    setReminders((rs) => rs.filter((r) => !sameOffset(r, o)));
                  }}
                >
                  <X className="h-3.5 w-3.5" aria-hidden />
                </button>
              </span>
            ))}
            {reminders.length < maxNewCardReminders && !customReminder && !pickingTime && (
              <DueReminderMenu
                due={editorDue}
                chosen={reminders}
                onPick={pickReminder}
                onCustom={() => setCustomReminder(true)}
                onPickTime={() => setPickingTime(true)}
              >
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 gap-1.5 rounded-full px-3 text-xs font-normal text-muted-foreground hover:text-foreground md:h-8"
                >
                  <BellPlus className="h-3.5 w-3.5" aria-hidden />
                  {reminders.length === 0 ? "Add reminder" : "Another"}
                </Button>
              </DueReminderMenu>
            )}
          </div>
          {pickingTime && <PickTimeForm due={editorDue} onAdd={pickReminder} onCancel={() => setPickingTime(false)} />}
          {customReminder && (
            <CustomOffsetForm due={editorDue} onAdd={pickReminder} onCancel={() => setCustomReminder(false)} />
          )}
          {reminderError && <p className="text-sm text-destructive">{reminderError}</p>}
        </div>
      )}

      {detailsError && <p className="px-5 pb-3 text-sm text-destructive">{detailsError}</p>}
      {mutation.error && (
        <p className="px-5 pb-3 text-sm text-destructive">
          {kanbanErrorText(mutation.error, "Couldn't create this card")}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3">
        {footnote && <p className="mr-auto text-xs text-muted-foreground">{footnote}</p>}
        {allowMore && (
          <label className="mr-auto flex min-h-11 cursor-pointer items-center gap-2 text-xs text-muted-foreground md:min-h-8">
            <button
              type="button"
              role="switch"
              aria-checked={more}
              onClick={() => setMore((m) => !m)}
              className={cn(
                "relative h-4 w-7 shrink-0 rounded-full border border-border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                more ? "bg-primary" : "bg-muted",
              )}
            >
              <span
                className={cn(
                  "absolute left-px top-1/2 h-3 w-3 -translate-y-1/2 rounded-full transition-transform",
                  more ? "translate-x-3 bg-primary-foreground" : "translate-x-0 bg-muted-foreground",
                )}
              />
            </button>
            Create more
          </label>
        )}
        {made && (
          <p role="status" className="w-full truncate text-xs text-muted-foreground sm:order-none sm:w-auto">
            Created “{made}”
          </p>
        )}
        <Button type="button" variant="ghost" className="min-h-11 md:min-h-9" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          type="submit"
          className="min-h-11 md:min-h-9"
          // A parent picked to start with waits for the board's cards, so
          // the card isn't made without it.
          disabled={mutation.isPending || !columnId || (!!parentId && boardCards.isLoading)}
        >
          Create
          <Kbd className="border-primary-foreground/30 bg-transparent text-primary-foreground/80">⌘↵</Kbd>
        </Button>
      </div>
    </form>
  );
}
