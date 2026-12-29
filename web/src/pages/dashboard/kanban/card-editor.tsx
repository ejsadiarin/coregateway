import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowLeft,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronRight,
  FolderInput,
  Link2,
  MoreHorizontal,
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
import { Textarea } from "@/components/ui/textarea";
import { useSheetClose } from "@/components/budget/ledger/use-sheet-close";
import { useUserTimezone } from "@/hooks/use-user-timezone";
import { fetchKanbanBoards, fetchKanbanReminders, kanbanErrorText } from "@/lib/kanban";
import { columnOption, statusLabel } from "@/lib/kanban-columns";
import { datesOf, dueOf, editorDueOf, type CardDates } from "@/lib/card-dates";
import { todayIn, wallNowIn } from "@/lib/kanban-schedule";
import { defaultReminders, reminderAt } from "@/lib/due-reminders";
import { cn } from "@/lib/utils";
import { isPastWeek, weekLabel, weekOptions } from "@/lib/weeks";
import type {
  KanbanCard,
  KanbanCardEdit,
  KanbanColumn,
  KanbanLabel,
  KanbanSubtask,
} from "@/types/kanban";
import { timeAgo } from "./board-logic";
import { DateProp } from "./card-dates";
import { CardDependencies, cardItems, DependenciesProp, ParentProp, useBoardCards, useCardLinks } from "./card-links";
import { PickList, PickRow, PropButton, PropPopover, usePropKeys } from "./card-props";
import { CardReminders } from "./card-reminders";
import { CardSheet } from "./card-sheet";
import { BoardMark, LabelDot, ProgressBar, StatusIcon } from "./kanban-ui";
import { progress, subtaskOptions } from "./subtask-logic";
import { useKanbanQueue } from "./use-kanban-queue";
import { useRemindersQueue } from "./use-reminders-queue";

// CardEditor opens a card as an issue opens in a tracker (coregateway#294):
// its title, description, subtasks and dependencies, and its properties
// (card-props.tsx) as chips under the title on a phone, in a column on the
// right from md up. Everything saves as it changes: a title or description when you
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
  // A sheet across the bottom of a phone, swiped down to close, and a card in
  // the middle of a wider screen (coregateway#161); closing it plays its exit
  // first.
  const sheet = useSheetClose(onClose);
  const close = sheet.close;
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
  const column = columns.find((c) => c.id === card?.column_id);
  const links = useCardLinks(boardId, card, columns, onSaved);
  const panelRef = useRef<HTMLDivElement>(null);
  usePropKeys(panelRef, true);

  // Cmd/Ctrl+Enter saves from anywhere in the panel.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      save();
    }
  };
  const saveState = saveMutation.isPending ? "Saving…" : saveMutation.isSuccess ? "Saved" : "";
  const iconButton =
    "grid h-10 w-10 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-8 md:w-8";

  return (
    <CardSheet
      open={card !== null && sheet.open}
      onDismiss={sheet.close}
      title="Edit card"
      description={`Status: ${card ? statusLabel[card.status] : ""}, from its column.`}
      onKeyDown={onKeyDown}
      // As tall as the card needs, up to most of the screen; on a wider
      // screen pinned near the top, so it grows down and never jumps as
      // its content changes.
      className="max-h-[92dvh] sm:top-[8dvh] sm:max-h-[84dvh] sm:translate-y-0 md:w-[min(920px,calc(100vw-3rem))]"
    >
      <div ref={panelRef} data-card-window="" className="flex min-h-0 flex-1 flex-col">
        <header className="flex h-11 shrink-0 items-center gap-0.5 pl-4 pr-2 md:pl-6">
          {back ? (
            <button
              type="button"
              onClick={back.onBack}
              aria-label={`Back to ${back.title}`}
              title={`Back to ${back.title}`}
              className="-ml-2 mr-auto flex h-10 min-w-0 items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground md:h-8"
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
              <span className="truncate">{back.title}</span>
            </button>
          ) : (
            <p className="mr-auto flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
              <BoardMark name={boardName} className="h-5 w-5 text-[10px]" />
              <span className="truncate">{boardName ?? "Board"}</span>
            </p>
          )}
          {/* Changes save as they're made: this says where that stands. */}
          <p className="shrink-0 px-2 text-[11px] text-muted-foreground" aria-live="polite">
            {saveState}
          </p>
          {card && (
            <CardMenu
              card={card}
              boards={boardsQuery.data?.filter((b) => b.id !== boardId)}
              onTransfer={(id) => transferMutation.mutate(id)}
              onArchive={handleArchive}
              onDelete={() => deleteMutation.mutate()}
              deleting={deleteMutation.isPending}
              className={iconButton}
            />
          )}
          <button type="button" aria-label="Close" title="Close (Esc). What you wrote is kept." className={iconButton} onClick={save}>
            <X className="h-4 w-4" aria-hidden />
          </button>
        </header>

        {/* Not a form: the pickers inside hold forms of their own. A phone
            stacks title, properties, the rest; from md up the properties
            stand in a column of their own on the right. */}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pb-[max(1rem,env(safe-area-inset-bottom))] md:grid md:min-h-[24rem] md:grid-cols-[minmax(0,1fr)_15.5rem] md:grid-rows-[auto_1fr] md:pb-0">
          <div className="px-4 md:px-6">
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
              className="min-h-0 w-full resize-none rounded-none border-0 bg-transparent px-0 py-1 text-xl font-semibold leading-snug tracking-tight shadow-none [field-sizing:content] focus-visible:ring-0 dark:bg-transparent md:text-[22px]"
            />
            {error && (
              <p role="alert" className="mt-1 text-sm text-destructive">
                {error}
              </p>
            )}
          </div>

          <aside className="px-4 pt-2 md:col-start-2 md:row-span-2 md:row-start-1 md:border-l md:border-border md:px-3 md:pb-4 md:pt-0">
            <div aria-label="Properties" role="group" className="flex flex-wrap items-center gap-2 md:sticky md:top-0 md:flex-col md:items-stretch md:gap-0.5">
              <PropPopover
                label="Column"
                trigger={
                  <PropButton
                    icon={card ? <StatusIcon status={card.status} /> : null}
                    label={`Column: ${column?.name ?? ""}`}
                    value={column?.name ?? "Column"}
                    layout="rows"
                    hotkey="S"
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
                      on: c.id === card?.column_id,
                    }))}
                    onPick={(id) => {
                      close();
                      if (id !== card?.column_id) onMove(id);
                    }}
                  />
                )}
              </PropPopover>

              {currentWeek && card && card.week !== undefined && (
                <PropPopover
                  label="Week"
                  trigger={
                    <PropButton
                      icon={<CalendarRange />}
                      label={`Week: ${plan === "backlog" ? "Backlog" : weekLabel(plan)}`}
                      value={plan === "backlog" ? "Backlog" : weekLabel(plan)}
                      layout="rows"
                      hotkey="W"
                      disabled={planLocked}
                      title={planLocked ? "In a past week, which stays as it was." : undefined}
                    />
                  }
                >
                  {(close) => (
                    <PickList
                      label="Week"
                      items={weekOptions(currentWeek, card.week).map((o) => ({ id: o.value, label: o.label, on: o.value === plan }))}
                      onPick={(p) => {
                        close();
                        setPlan(p);
                        commit({ plan: p });
                      }}
                    />
                  )}
                </PropPopover>
              )}

              <DateProp value={dates} onChange={setDates} onDone={(d) => commit({ dates: d })} today={todayIn(new Date(), zone)} layout="rows" />

              {card && <CardReminders card={card} due={editorDueOf(dates)} layout="rows" />}

              <PropPopover
                label="Labels"
                trigger={
                  <PropButton
                    icon={<Tag />}
                    label={card?.labels.length ? `Labels: ${card.labels.map((l) => l.name).join(", ")}` : "Labels"}
                    value={card?.labels.length ? <LabelNames labels={card.labels} /> : undefined}
                    layout="rows"
                    hotkey="L"
                  />
                }
              >
                {() => (
                  <PickList
                    label="Labels"
                    items={labels.map((l) => ({ id: l.id, label: l.name, icon: <LabelDot label={l} />, on: applied.has(l.id) }))}
                    empty="None on this board yet. Add them from the board's ⋯ menu, under Labels."
                    onPick={(id) => labelMutation.mutate({ label: labels.find((l) => l.id === id)!, on: !applied.has(id) })}
                  />
                )}
              </PropPopover>

              {card && (
                <ParentProp boardId={boardId} card={card} columns={columns} layout="rows" onOpenCard={onOpenCard} onSaved={onSaved} />
              )}
              {card?.blocked_by && <DependenciesProp boardId={boardId} card={card} layout="rows" links={links} />}
            </div>
          </aside>

          <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-5 px-4 pt-4 md:col-start-1 md:row-start-2 md:px-6 md:pb-6 md:pt-1">
            <Description id={`${formId}-description`} value={description} onChange={setDescription} onDone={() => commit()} />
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
            {card && <CardDependencies card={card} links={links} onOpenCard={onOpenCard} />}
          </div>
        </div>
      </div>
    </CardSheet>
  );
}

// LabelNames is a card's labels in its property: their dots and names.
export function LabelNames({ labels }: { labels: KanbanLabel[] }) {
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
      {labels.map((l) => (
        <span key={l.id} className="inline-flex min-w-0 items-center gap-1.5">
          <LabelDot label={l} className="h-1.5 w-1.5" />
          <span className="truncate">{l.name}</span>
        </span>
      ))}
    </span>
  );
}

// CardMenu is what is done to a card rarely: another board, the archive,
// deleting it (held down, not tapped), and when it was made.
function CardMenu({
  card,
  boards,
  onTransfer,
  onArchive,
  onDelete,
  deleting,
  className,
}: {
  card: KanbanCard;
  // The other boards; undefined while they load.
  boards: { id: string; name: string }[] | undefined;
  onTransfer: (board: string) => void;
  onArchive: () => void;
  onDelete: () => void;
  deleting: boolean;
  className: string;
}) {
  const [moving, setMoving] = useState(false);
  return (
    <PropPopover
      label="Card options"
      align="end"
      onOpenChange={() => setMoving(false)}
      trigger={
        <button type="button" aria-label="Card options" title="Card options" className={className}>
          <MoreHorizontal className="h-4 w-4" aria-hidden />
        </button>
      }
    >
      {(close) =>
        moving ? (
          <PickList
            label={card.subtasks?.length ? "Move to, with its subtasks" : "Move to"}
            loading={!boards}
            empty="No other board yet."
            items={(boards ?? []).map((b) => ({
              id: b.id,
              label: b.name,
              icon: <BoardMark name={b.name} className="h-5 w-5 text-[10px]" />,
            }))}
            onPick={(id) => {
              close();
              onTransfer(id);
            }}
          />
        ) : (
          <>
            <PickRow icon={<FolderInput />} onClick={() => setMoving(true)}>
              Move to board
            </PickRow>
            <PickRow
              icon={<Archive />}
              onClick={() => {
                close();
                onArchive();
              }}
            >
              Archive
            </PickRow>
            <HoldToConfirm
              className="min-h-11 w-full justify-start rounded-md border-transparent bg-transparent px-2 text-[13px] text-destructive hover:bg-destructive/10 data-[holding]:text-destructive md:min-h-8"
              onConfirm={onDelete}
              pending={deleting}
            >
              <span className="inline-flex items-center gap-2.5">
                <Trash2 className="h-4 w-4" aria-hidden />
                Hold to delete
              </span>
            </HoldToConfirm>
            {card.created_at && (
              <p className="mt-1 border-t border-border px-2 pb-1 pt-2 text-[11px] text-muted-foreground">
                Created {ago(card.created_at)}
                <br />
                Edited {ago(card.updated_at)}
              </p>
            )}
          </>
        )
      }
    </PropPopover>
  );
}

// ago is how long ago a time was.
const ago = (at: string) => timeAgo(at, new Date()) || "just now";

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

  // Room for the fold arrows, where any subtask has one.
  const nested = addingUnder !== null || subtasks.some((s) => s.subtasks?.length);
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
            <span className={cn("shrink-0", nested ? "w-8 md:w-6" : "w-1.5 md:w-1")} aria-hidden />
          )}
          <PropPopover
            label={`Status of ${s.title}`}
            trigger={
              <button
                type="button"
                aria-label={`Status of ${s.title}: ${statusLabel[s.status]}. Change it`}
                title={`${statusLabel[s.status]}: change the status`}
                className="-mx-1.5 flex h-11 w-8 shrink-0 items-center justify-center rounded-md hover:bg-muted/50 md:-mx-1 md:h-8 md:w-6"
              >
                <StatusIcon status={s.status} />
              </button>
            }
          >
            {(close) => (
              <PickList
                label="Move to"
                items={columns.map((c) => ({
                  id: c.id,
                  label: c.name,
                  icon: <StatusIcon status={c.status} />,
                  on: c.id === s.column_id,
                }))}
                onPick={(columnId) => {
                  close();
                  if (columnId !== s.column_id) setStatus.mutate({ sub: s, columnId });
                }}
              />
            )}
          </PropPopover>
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
          <PropPopover
            label={`Options for ${s.title}`}
            align="end"
            trigger={
              <button
                type="button"
                aria-label={`Options for ${s.title}`}
                title="Options"
                className="grid h-11 w-9 shrink-0 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-visible:opacity-100 data-[state=open]:opacity-100 md:h-8 md:w-8 md:opacity-0 md:group-hover:opacity-100"
              >
                <MoreHorizontal className="h-4 w-4" aria-hidden />
              </button>
            }
          >
            {(close) => (
              <>
                <PickRow
                  icon={<Plus />}
                  onClick={() => {
                    close();
                    // Once the menu has handed the focus back.
                    window.setTimeout(() => setAddingUnder(s.id), 0);
                    setFolded((f) => {
                      const next = new Set(f);
                      next.delete(s.id);
                      return next;
                    });
                  }}
                >
                  Add a subtask under it
                </PickRow>
                <PickRow
                  icon={<Unlink />}
                  disabled={link.isPending}
                  onClick={() => {
                    close();
                    link.mutate({ sub, parent: null });
                  }}
                >
                  Take out of this card
                </PickRow>
              </>
            )}
          </PropPopover>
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
      <div className={cn("flex items-center gap-2 text-xs text-muted-foreground", total === 0 && "sr-only")}>
        <h3 id={headingId} className="font-normal">
          Subtasks
        </h3>
        {total > 0 && (
          <>
            <span className="font-mono tabular-nums">
              {done}/{total}
            </span>
            <ProgressBar done={done} inProgress={inProgress} total={total} className="max-w-24" />
          </>
        )}
      </div>
      {total > 0 && <ul className="-mx-2 grid grid-cols-[minmax(0,1fr)]">{subtasks.map((s) => row(s, 0, card.id))}</ul>}
      <form
        className="-mx-2 flex items-center rounded-md pl-2 focus-within:bg-muted/40 hover:bg-muted/40"
        onSubmit={(e) => {
          e.preventDefault();
          e.stopPropagation();
          submit();
        }}
      >
        <Plus className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        <Input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          enterKeyHint="enter"
          placeholder="Add a subtask"
          aria-label="New subtask"
          className="min-h-11 min-w-0 flex-1 border-transparent bg-transparent px-2 text-sm shadow-none focus-visible:border-transparent focus-visible:ring-0 dark:bg-transparent md:min-h-8 md:text-[13px]"
        />
        {title.trim() ? (
          <Button type="submit" variant="ghost" className="min-h-11 shrink-0 px-3 text-xs md:min-h-8">
            Add
          </Button>
        ) : (
          <>
            {onNewSubtask && (
              <button
                type="button"
                aria-label="New card as a subtask"
                title="New card under this one, with a date, labels and the rest"
                className={subtaskButton}
                onClick={() => onNewSubtask(card)}
              >
                <SquarePen className="h-4 w-4" aria-hidden />
              </button>
            )}
            <PropPopover
              label="Put under this card"
              align="end"
              className="w-72"
              trigger={
                <button
                  type="button"
                  aria-label="Link a card as a subtask"
                  title="Put a card of this board under this one"
                  disabled={link.isPending}
                  className={subtaskButton}
                >
                  <Link2 className="h-4 w-4" aria-hidden />
                </button>
              }
            >
              {(close) => (
                <PickList
                  label="Put under this card"
                  items={cardItems(linkable)}
                  loading={cards.isLoading}
                  empty="No card on this board can be one."
                  onPick={(id) => {
                    close();
                    link.mutate({ sub: linkable.find((k) => k.id === id)!, parent: card.id });
                  }}
                />
              )}
            </PropPopover>
          </>
        )}
      </form>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </section>
  );
}

const subtaskButton =
  "grid h-11 w-10 shrink-0 place-items-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-8 md:w-8";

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
          placeholder="Add a description…"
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
