import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, CornerLeftUp, LayoutTemplate, Tag, Waypoints, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { DialogTitle } from "@/components/ui/dialog";
import { useSheetClose } from "@/components/budget/ledger/use-sheet-close";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { readCardDraft, saveCardDraft } from "@/lib/card-draft";
import { feedKey } from "@/lib/feed";
import { kanbanErrorText, type FeedNote } from "@/lib/kanban";
import { columnOption, newCardColumn } from "@/lib/kanban-columns";
import { weekLabel } from "@/lib/weeks";
import type { KanbanCard, KanbanColumn, KanbanLabel } from "@/types/kanban";
import { CardSheet } from "./card-sheet";
import { BoardMark, LabelDot, StatusIcon } from "./kanban-ui";
import { Kbd } from "@/components/ui/kbd";
import { applyTemplate, useBoardTemplates } from "./template-logic";
import { TemplateSummary } from "./templates";
import { byStatus } from "./subtask-logic";
import { useKanbanQueue } from "./use-kanban-queue";
import { useRemindersQueue } from "./use-reminders-queue";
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
import { DateProp, Switch } from "./card-dates";
import { LabelNames } from "./card-editor";
import { cardItems, DependenciesPicker, useBoardCards } from "./card-links";
import { PickList, PropButton, PropPopover, usePropKeys } from "./card-props";
import { NewReminders } from "./card-reminders";
import { useUserTimezone } from "@/hooks/use-user-timezone";

// NewCardDialog is the board's one create action, a composer
// (coregateway#296): a title, a description, and one row with everything
// else, starting in the column (or on the day) whose + opened it. With Create more on, it stays open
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
  // date is the day it is due, from a day's + in the List view.
  state: { columnId?: string; parentId?: string; week?: string | null; date?: string } | null;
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
            initialDate={state.date}
            draftKey={`${boardId}|${state.parentId ?? ""}`}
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
    <CardSheet open={sheet.open} onDismiss={() => finish(onClose)} description={description} className="max-h-[92dvh] sm:top-[12dvh] sm:max-h-[80dvh] sm:translate-y-0 md:w-[min(780px,calc(100vw-3rem))]">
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
  initialDate,
  initialTitle = "",
  draftKey,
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
  // The day it is due, picked to start with.
  initialDate?: string;
  initialTitle?: string;
  // Where what is typed is kept when it closes uncreated, for the next time.
  draftKey?: string;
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
  const [draft, setDraft] = useState(() => readCardDraft(draftKey));
  const [title, setTitle] = useState(draft?.title ?? initialTitle);
  const [description, setDescription] = useState(draft?.description ?? "");
  const [chosenColumnId, setColumnId] = useState(initialColumnId ?? "");
  const [missingTitle, setMissingTitle] = useState(false);
  const [more, setMore] = useState(false);
  const [made, setMade] = useState("");
  // The card's due: none, a day (with a time), or a range (coreban#62).
  const zone = useUserTimezone().data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const now = wallNowIn(new Date(), zone);
  const [dates, setDatesState] = useState<CardDates | null>(
    initialDate ? { due: initialDate, time: "", start: null } : (draft?.dates ?? null),
  );
  // Reminders before the due, as a calendar event's notifications (at most
  // maxNewCardReminders); made on the card once it is. Until one is added or
  // removed by hand they are the defaults for the dates (defaultReminders),
  // or a picked template's (coregateway#230), and follow them; after, those
  // that no longer fit the dates go (a day's don't fit a timed due, nor the
  // reverse) and a picked date and time stays.
  const [reminders, setReminders] = useState<DueOffset[]>(() => {
    const due = editorDueOf(dates);
    return due ? defaultReminders(due, now) : [];
  });
  const [ownReminders, setOwnReminders] = useState(false);
  const [templateReminders, setTemplateReminders] = useState<DueOffset[] | null>(null);
  const startingReminders = (due: EditorDue, from = templateReminders) =>
    from ? fittingReminders(from, due, now) : defaultReminders(due, now);
  const [reminderError, setReminderError] = useState("");
  const editorDue = editorDueOf(dates);
  const setDates = (next: CardDates | null) => {
    const nextDue = editorDueOf(next);
    // No date takes those that count from it; a picked date and time stays.
    if (!nextDue) {
      const kept = reminders.filter((r) => "at" in r);
      setReminders(kept);
      setOwnReminders(kept.length > 0);
    } else if (!ownReminders) {
      setReminders(startingReminders(nextDue));
    } else {
      setReminders((rs) => rs.filter((r) => fits(nextDue, r)));
    }
    setDatesState(next);
  };
  const reminderQueue = useRemindersQueue();
  const pickReminder = (o: DueOffset) => {
    setReminderError("");
    setOwnReminders(true);
    setReminders((rs) => (rs.some((r) => sameOffset(r, o)) || rs.length >= maxNewCardReminders ? rs : [...rs, o]));
  };
  const [chosen, setChosen] = useState<string[]>(draft?.labelIds ?? []);
  // Every change is kept, so any way of closing leaves it there. Once the
  // card is made nothing is.
  const created = useRef(false);
  useEffect(() => {
    if (!created.current) saveCardDraft(draftKey, { title, description, dates, labelIds: chosen });
  }, [draftKey, title, description, dates, chosen]);
  // The card it is a subtask of (coreban#72), picked from the board's
  // cards. It stays picked through Create more,
  // so a card's subtasks can be added one after another.
  const [parentId, setParentId] = useState(initialParentId ?? "");
  const boardCards = useBoardCards(boardId);
  // The cards it waits for (coreban#77), where coreban has them.
  const [blockers, setBlockers] = useState<string[]>([]);
  const canBlock = !!boardCards.data?.some((k) => k.blocked_by);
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
  // momentOf is when a reminder rings: its own moment, or by the due.
  const momentOf = (o: DueOffset) => ("at" in o ? o.at : editorDue && reminderAt(editorDue, o));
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
  const clear = () => {
    setDraft(undefined);
    setTitle("");
    setDescription("");
    setDatesState(null);
    setReminders([]);
    setOwnReminders(false);
    setTemplateReminders(null);
    setBlockers([]);
    setTemplate("");
    titleRef.current?.focus();
  };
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
        for (const o of kept) {
          const at = momentOf(o);
          if (at) await reminderQueue.create({ message: "", schedule: { kind: "once", at }, card });
        }
        for (const label of labels.filter((l) => chosen.includes(l.id))) {
          await queue.setCardLabel(card, label, true);
          card = { ...card, labels: [...card.labels, label] };
        }
        for (const blocker of (boardCards.data ?? []).filter((k) => blockers.includes(k.id))) {
          await queue.setBlocker(card.id, blocker, true);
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
        // Labels, column and parent stay, for a run of cards of one kind.
        clear();
      } else {
        created.current = true;
        saveCardDraft(draftKey, { title: "", description: "", dates: null, labelIds: [] });
      }
    },
  });

  const create = () => {
    const t = title.trim();
    if (mutation.isPending || (parentId && boardCards.isLoading)) return;
    setMissingTitle(!t);
    // A reminder whose moment has already passed would never send. A
    // default that has passed while the form was open is just dropped.
    const isPast = (o: DueOffset) => (momentOf(o) ?? "") <= now;
    const kept = ownReminders ? reminders : reminders.filter((o) => !isPast(o));
    const passed = kept.filter(isPast);
    if (passed.length > 0) {
      setReminderError(`“${describeOffset(passed[0])}” has already passed. Remove it, or move the due.`);
      return;
    }
    setReminderError("");
    if (t) mutation.mutate({ title: t, description: description.trim(), kept });
  };

  const formRef = useRef<HTMLFormElement>(null);
  usePropKeys(formRef);
  const column = columns.find((c) => c.id === columnId);
  const chosenLabels = labels.filter((l) => chosen.includes(l.id));

  return (
    <form
      ref={formRef}
      data-card-window=""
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
      <div className="flex h-11 items-center gap-2 pl-4 pr-2 text-xs text-muted-foreground md:pl-5">
        <BoardMark name={boardName} className="h-5 w-5 text-[10px]" />
        <span className="truncate">{boardName ?? "Board"}</span>
        <span aria-hidden>/</span>
        <DialogTitle className="shrink-0 text-xs font-normal text-foreground">New card</DialogTitle>
        {(backlog || week) && <span className="truncate">{backlog ? "Backlog" : weekLabel(week!)}</span>}
        <button
          type="button"
          aria-label="Close"
          title="Close (Esc)"
          onClick={onCancel}
          className="ml-auto grid h-10 w-10 shrink-0 place-items-center rounded-md hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-8 md:w-8"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>

      <div className="grid gap-0.5 px-4 pb-2 md:px-5">
        <Label htmlFor={`${id}-title`} className="sr-only">
          Title
        </Label>
        {/* One line that wraps: Enter creates, as in a single-line field. */}
        <Textarea
          ref={titleRef}
          id={`${id}-title`}
          rows={1}
          value={title}
          onChange={(e) => {
            setTitle(e.target.value.replace(/\n/g, " "));
            setMissingTitle(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              create();
            }
          }}
          aria-invalid={missingTitle || undefined}
          placeholder="Card title"
          className="min-h-0 resize-none rounded-none border-0 bg-transparent px-0 py-1 text-xl font-semibold leading-snug tracking-tight shadow-none [field-sizing:content] focus-visible:ring-0 dark:bg-transparent md:text-xl"
          autoFocus
        />
        {missingTitle && (
          <p role="alert" className="text-sm text-destructive">
            Give the card a title first.
          </p>
        )}
        <Label htmlFor={`${id}-description`} className="sr-only">
          Description
        </Label>
        <Textarea
          id={`${id}-description`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Add a description…"
          className="max-h-[40dvh] min-h-[4.5rem] resize-none rounded-none border-0 bg-transparent px-0 py-1 text-sm shadow-none [field-sizing:content] focus-visible:ring-0 dark:bg-transparent md:min-h-28"
        />
      </div>

      <div role="group" aria-label="Properties" className="flex flex-wrap items-center gap-2 px-4 pb-3 md:gap-1.5 md:px-5">
        {boardPicker}
        <PropPopover
          label="Column"
          trigger={
            <PropButton
              icon={column ? <StatusIcon status={column.status} /> : null}
              label={`Column: ${column?.name ?? ""}`}
              value={column?.name ?? "Column"}
              layout="chips"
              hotkey="S"
              disabled={columns.length === 0}
            />
          }
        >
          {(close) => (
            <PickList
              label="Column"
              items={columns.map((c) => ({
                id: c.id,
                label: columnOption(c),
                icon: <StatusIcon status={c.status} />,
                on: c.id === columnId,
              }))}
              onPick={(c) => {
                setColumnId(c);
                close();
              }}
            />
          )}
        </PropPopover>

        <DateProp value={dates} onChange={setDates} today={todayIn(new Date(), zone)} layout="chips" />

        <NewReminders
          due={editorDue}
          reminders={reminders}
          max={maxNewCardReminders}
          now={now}
          layout="chips"
          onAdd={pickReminder}
          onRemove={(o) => {
            setReminderError("");
            setOwnReminders(true);
            setReminders((rs) => rs.filter((r) => !sameOffset(r, o)));
          }}
        />

        {labels.length > 0 && (
          <PropPopover
            label="Labels"
            trigger={
              <PropButton
                icon={<Tag />}
                label={chosenLabels.length ? `Labels: ${chosenLabels.map((l) => l.name).join(", ")}` : "Labels"}
                value={chosenLabels.length ? <LabelNames labels={chosenLabels} /> : undefined}
                layout="chips"
                hotkey="L"
              />
            }
          >
            {() => (
              <PickList
                label="Labels"
                items={labels.map((l) => ({ id: l.id, label: l.name, icon: <LabelDot label={l} />, on: chosen.includes(l.id) }))}
                onPick={(l) => setChosen((c) => (c.includes(l) ? c.filter((x) => x !== l) : [...c, l]))}
              />
            )}
          </PropPopover>
        )}

        <PropPopover
          label="Parent"
          className="w-72"
          trigger={
            <PropButton
              icon={<CornerLeftUp />}
              label={parent ? `Parent: ${parent.title}` : "Parent"}
              value={parent?.title}
              layout="chips"
              hotkey="P"
              className="md:max-w-56"
            />
          }
        >
          {(close) => (
            <PickList
              label="Subtask of"
              loading={boardCards.isLoading}
              empty="No card on this board yet."
              items={cardItems(parents, (k) => k.id === parent?.id)}
              onPick={(k) => {
                // Picked again, it comes off.
                setParentId(k === parent?.id ? "" : k);
                close();
              }}
            />
          )}
        </PropPopover>

        {canBlock && (
          <PropPopover
            label="Blocked by"
            className="w-72"
            trigger={
              <PropButton
                icon={<Waypoints />}
                label="Blocked by"
                value={blockers.length ? `Blocked by ${blockers.length}` : undefined}
                layout="chips"
                hotkey="B"
              />
            }
          >
            {() => (
              <DependenciesPicker
                cards={boardCards.data ?? []}
                blockedBy={blockers}
                onSet={(_, k, on) => setBlockers((b) => (on ? [...b, k.id] : b.filter((x) => x !== k.id)))}
              />
            )}
          </PropPopover>
        )}

        {templates.length > 0 && (
          <PropPopover
            label="Start from a template"
            className="w-72"
            trigger={<PropButton icon={<LayoutTemplate />} label="Template" value={template || undefined} layout="chips" hotkey="T" />}
          >
            {(close) => (
              <ul>
                {templates.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => {
                        close();
                        pickTemplate(t);
                      }}
                      className="grid min-h-11 w-full gap-1 rounded-md px-2 py-2 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                    >
                      <span className="truncate text-[13px]">{t.name}</span>
                      <TemplateSummary template={t} columns={columns} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </PropPopover>
        )}
      </div>

      {[reminderError, detailsError, mutation.error && kanbanErrorText(mutation.error, "Couldn't create this card")]
        .filter(Boolean)
        .map((text) => (
          <p key={text} role="alert" className="px-4 pb-3 text-sm text-destructive md:px-5">
            {text}
          </p>
        ))}

      <div className="flex items-center gap-3 border-t border-border px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-2 md:px-5">
        {footnote && <p className="text-xs text-muted-foreground">{footnote}</p>}
        {made && (
          <p role="status" className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <Check className="h-3.5 w-3.5 shrink-0 text-[var(--chart-2)]" aria-hidden />
            <span className="truncate">Created “{made}”</span>
          </p>
        )}
        {draft && !made && (
          <button
            type="button"
            onClick={() => {
              setChosen([]);
              clear();
            }}
            className="min-h-10 rounded-md text-xs text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-8"
          >
            Clear draft
          </button>
        )}
        <span className="flex-1" />
        {allowMore && <Switch on={more} label="Create more" onChange={setMore} />}
        <Button
          type="submit"
          className="h-10 px-4 md:h-8"
          // A parent picked to start with waits for the board's cards, so
          // the card isn't made without it.
          disabled={mutation.isPending || !columnId || (!!parentId && boardCards.isLoading)}
        >
          Create
          <Kbd className="border-primary-foreground/30 bg-transparent text-primary-foreground/80">↵</Kbd>
        </Button>
      </div>
    </form>
  );
}
