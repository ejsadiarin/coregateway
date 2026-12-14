import { useId, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import {
  AlignLeft,
  Archive,
  Bell,
  BellPlus,
  CalendarClock,
  CalendarRange,
  ChevronRight,
  Columns3,
  CornerLeftUp,
  Eye,
  ListChecks,
  Pencil,
  Plus,
  Tag,
  Trash2,
  Unlink,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HoldToConfirm } from "@/components/ui/hold-to-confirm";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useSheetClose, useSheetIsPhone } from "@/components/budget/ledger/use-sheet-close";
import { useOutbox } from "@/contexts/outbox-context";
import { useUserTimezone } from "@/hooks/use-user-timezone";
import { fetchKanbanCards, fetchKanbanReminders, kanbanErrorText } from "@/lib/kanban";
import { columnOption, statusLabel } from "@/lib/kanban-columns";
import { datesOf, dueOf, editorDueOf, type CardDates } from "@/lib/card-dates";
import { describeSchedule, reminderStatus, todayIn, wallNowIn } from "@/lib/kanban-schedule";
import { describeOffset, reminderAt, type DueOffset, type EditorDue } from "@/lib/due-reminders";
import { markdownProseClass } from "@/lib/markdown";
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
import { CardDatesField } from "./card-dates";
import { CardSheet } from "./card-sheet";
import { ReminderForm } from "./reminders";
import { CustomOffsetForm, DueReminderMenu, PickTimeForm } from "./due-reminder-menu";
import { withQueuedReminders } from "./reminders-outbox";
import { useKanbanQueue } from "./use-kanban-queue";
import { useRemindersQueue } from "./use-reminders-queue";
import { labelTint, timeAgo } from "./board-logic";
import { Kbd, LabelDot, ProgressBar, StatusIcon } from "./kanban-ui";

// CardEditor opens a card in a side panel, as an issue opens in a tracker:
// its title, then its properties as compact icon rows, then its
// description, so the whole card reads at a glance without scrolling. The
// column and labels apply at once; the rest waits for Save.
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
    onSuccess: done,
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

  const deleteMutation = useMutation({
    mutationFn: () => queue.deleteCard(card!.id),
    onSuccess: done,
    onError: (err) => setError(kanbanErrorText(err, "Couldn't delete this card")),
  });

  // pendingEdit is what the form changed, or null (with the problem shown)
  // when it can't be saved as it stands.
  const pendingEdit = (): KanbanCardEdit | null => {
    if (!card) return null;
    const t = title.trim();
    setError(t ? "" : "A card needs a title.");
    if (!t) return null;
    const edit: KanbanCardEdit = {};
    if (t !== card.title) edit.title = t;
    if (description !== card.description) edit.description = description;
    const due = dueOf(dates);
    if (JSON.stringify(due) !== JSON.stringify(dueOf(datesOf(card.due)))) edit.due = due;
    if (currentWeek && plan !== initialPlan) edit.week = plan === "backlog" ? null : plan;
    return edit;
  };

  const save = () => {
    if (saveMutation.isPending) return;
    const edit = pendingEdit();
    if (!edit) return;
    if (Object.keys(edit).length === 0) {
      close();
      return;
    }
    saveMutation.mutate(edit);
  };

  // Archiving keeps any edits made in the form.
  const handleArchive = () => {
    if (saveMutation.isPending) return;
    const edit = pendingEdit();
    if (edit) saveMutation.mutate({ ...edit, archived: true });
  };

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
        <header className={cn("flex h-12 shrink-0 items-center gap-1 border-b border-border pl-4 md:pl-6", inSheet ? "pr-2" : "pr-12")}>
          <p className="flex min-w-0 flex-1 items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            <span className="truncate">{boardName ?? "Board"}</span>
            <ChevronRight className="h-3 w-3 shrink-0" aria-hidden />
            {card && <StatusIcon status={card.status} className="h-3 w-3" />}
            <span className="truncate">{column?.name ?? "Card"}</span>
          </p>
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
        </header>

        {/* Not a form: the reminders inside hold forms of their own. */}
        <div className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto p-4 md:p-6">
          <div>
            <Label htmlFor={`${formId}-title`} className="sr-only">
              Title
            </Label>
            <Textarea
              id={`${formId}-title`}
              rows={1}
              value={title}
              onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  save();
                }
              }}
              placeholder="Card title"
              className="-mx-2 min-h-11 w-[calc(100%+1rem)] resize-none border-transparent bg-transparent px-2 py-1.5 text-lg font-semibold leading-snug tracking-tight shadow-none [field-sizing:content] hover:border-border focus-visible:border-border dark:bg-transparent md:text-xl"
            />
            {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
          </div>

          <div aria-label="Properties" role="group" className="grid divide-y divide-border rounded-lg border border-border bg-muted/15">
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
                <Select value={plan} onValueChange={setPlan} disabled={planLocked}>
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
              <CardDatesField
                value={dates}
                onChange={setDates}
                today={todayIn(new Date(), zone)}
                className={dates ? "px-2" : "w-fit"}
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

            {card && !card.subtasks?.length && (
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
                card={card}
                due={editorDueOf(dates)}
              />
            )}
          </div>

          {card && !card.parent_id && (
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

          <Tabs defaultValue="write" className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label
                htmlFor={`${formId}-description`}
                className="flex items-center gap-2 text-xs font-normal text-muted-foreground"
              >
                <AlignLeft className="h-4 w-4" aria-hidden />
                Description
              </Label>
              <TabsList className="h-8">
                <TabsTrigger value="write" className="gap-1 px-2 text-xs">
                  <Pencil className="h-3 w-3" aria-hidden />
                  Write
                </TabsTrigger>
                <TabsTrigger value="preview" className="gap-1 px-2 text-xs">
                  <Eye className="h-3 w-3" aria-hidden />
                  Preview
                </TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="write" className="mt-0">
              {/* Grows with what's written, so a short note stays short. */}
              <Textarea
                id={`${formId}-description`}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Add notes, links, `commands`… Markdown works."
                spellCheck={false}
                className="min-h-28 max-h-[60vh] font-mono text-xs leading-relaxed [field-sizing:content]"
              />
            </TabsContent>
            <TabsContent value="preview" className="mt-0">
              <div className={cn("min-h-28 rounded-md border border-border p-3", markdownProseClass)}>
                {description.trim() === "" ? (
                  <p className="text-xs text-muted-foreground">Nothing to preview yet.</p>
                ) : (
                  <ReactMarkdown>{description}</ReactMarkdown>
                )}
              </div>
            </TabsContent>
          </Tabs>
        </div>

        <footer
          className={cn(
            "flex shrink-0 items-center justify-end gap-2 border-t border-border px-4 pt-3 md:px-6",
            inSheet ? "pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-3" : "pb-3",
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
          <span className="hidden items-center gap-1 text-xs text-muted-foreground md:flex">
            <Kbd>⌘</Kbd>
            <Kbd>Enter</Kbd>
          </span>
          <Button type="button" variant="ghost" className="min-h-11 md:min-h-9" onClick={close}>
            Cancel
          </Button>
          <Button type="button" className="min-h-11 md:min-h-9" disabled={saveMutation.isPending} onClick={save}>
            Save
          </Button>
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
        className="h-[92dvh] sm:h-[88dvh]"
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
  const name = "font-mono text-[10px] font-normal uppercase tracking-[0.18em] text-muted-foreground";
  return (
    <div className="grid grid-cols-[1.5rem_minmax(0,1fr)] items-start gap-x-1 px-2 md:grid-cols-[1.5rem_5.5rem_minmax(0,1fr)]">
      <span className="flex h-12 items-center justify-center text-muted-foreground md:h-10" title={label}>
        {icon}
      </span>
      {htmlFor ? (
        <Label htmlFor={htmlFor} className={cn("sr-only md:not-sr-only md:flex md:h-10 md:items-center", name)}>
          {label}
        </Label>
      ) : (
        <span aria-hidden className={cn("hidden md:flex md:h-10 md:items-center", name)}>
          {label}
        </span>
      )}
      <div className="grid min-w-0 gap-1 py-0.5 md:py-1">{children}</div>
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
function CardReminders({ card, due }: { card: KanbanCard; due: EditorDue | null }) {
  const queryClient = useQueryClient();
  const outbox = useOutbox();
  const queue = useRemindersQueue();
  const [adding, setAdding] = useState(false);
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
  const addButton = (
    <Button
      type="button"
      variant="ghost"
      className="min-h-11 shrink-0 px-2 text-xs text-muted-foreground hover:text-foreground md:min-h-8"
      disabled={beforeDueMutation.isPending}
      onClick={due ? undefined : () => setAdding(true)}
    >
      <BellPlus className="h-3.5 w-3.5" aria-hidden />
      Add reminder
    </Button>
  );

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
          <p
            className="min-w-0 flex-1 truncate px-2 text-xs text-muted-foreground"
            title="Reminders on a card stay quiet while it's Done or archived."
          >
            {remindersQuery.isLoading
              ? "Loading…"
              : reminders.length === 0
                ? "None"
                : `${reminders.length} on this card`}
          </p>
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
// cards to put it under. A card with subtasks of its own has none: they are
// one level deep.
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
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState("");
  const cards = useBoardCards(boardId);
  const link = useMutation({
    mutationFn: (parent: string | null) => queue.editCard(card, { parent_id: parent }),
    onMutate: () => setError(""),
    onSuccess: () => {
      setPicking(false);
      onSaved();
    },
    onError: (err) => setError(kanbanErrorText(err, "Couldn't change this card's parent")),
  });
  // Any card that isn't itself a subtask, this one aside.
  const parents = (cards.data ?? []).filter((k) => k.id !== card.id && !k.parent_id);
  const ghost =
    "min-h-11 border-transparent bg-transparent px-2 shadow-none hover:bg-muted/50 focus:border-border md:min-h-8";
  const parent = card.parent_id ? (card.parent ?? { id: card.parent_id, title: "" }) : null;

  return (
    <Property icon={<CornerLeftUp className="h-4 w-4" aria-hidden />} label="Parent">
      {parent ? (
        <div className="flex min-h-11 items-center gap-1 md:min-h-8">
          {onOpenCard ? (
            <button
              type="button"
              onClick={() => onOpenCard(parent.id)}
              className="min-w-0 flex-1 truncate rounded-md px-2 py-1 text-left text-sm hover:bg-muted/50"
              title="Open the parent card"
            >
              {parent.title || "Parent card"}
            </button>
          ) : (
            <p className="min-w-0 flex-1 truncate px-2 text-sm">{parent.title || "Parent card"}</p>
          )}
          {parent.archived && <span className="shrink-0 text-xs text-muted-foreground">Archived</span>}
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
      ) : picking ? (
        <Select open onOpenChange={(open) => !open && setPicking(false)} onValueChange={(id) => link.mutate(id)}>
          <SelectTrigger className={ghost} aria-label="Parent card">
            <SelectValue placeholder={cards.isLoading ? "Loading…" : "Pick the card this is part of"} />
          </SelectTrigger>
          <SelectContent>
            {parents.length === 0 ? (
              <p className="px-2 py-1.5 text-xs text-muted-foreground">No other cards on this board.</p>
            ) : (
              parents.map((k) => (
                <SelectItem key={k.id} value={k.id}>
                  <span className="flex items-center gap-2">
                    <StatusIcon status={k.status} />
                    <span className="truncate">{k.title}</span>
                  </span>
                </SelectItem>
              ))
            )}
          </SelectContent>
        </Select>
      ) : (
        <div className="flex min-h-11 items-center md:min-h-8">
          <p className="min-w-0 flex-1 px-2 text-xs text-muted-foreground">None</p>
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 shrink-0 px-2 text-xs text-muted-foreground hover:text-foreground md:min-h-8"
            onClick={() => setPicking(true)}
          >
            <CornerLeftUp className="h-3.5 w-3.5" aria-hidden />
            Make a subtask
          </Button>
        </div>
      )}
      {error && <p className="px-2 pb-1 text-xs text-destructive">{error}</p>}
    </Property>
  );
}

// CardSubtasks is a card's subtasks (coreban#72), like a tracker's
// sub-issues: how far they've got, each with where it stands, opening as a
// card of its own; a new one by its title; and a card of the board put
// under this one. A subtask has none of its own.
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
  const [linking, setLinking] = useState(false);
  const [error, setError] = useState("");
  const headingId = useId();
  const subtasks = card.subtasks ?? [];
  const done = subtasks.filter((s) => s.status === "done").length;
  const inProgress = subtasks.filter((s) => s.status === "in_progress").length;
  // A new subtask starts in the board's first Todo column.
  const startColumn = columns.find((c) => c.status === "todo") ?? columns[0];
  // On a weekly board it joins its parent's week, or the current one for a
  // parent left in a week that has ended.
  const week =
    currentWeek && card.week !== undefined && !isPastWeek(card.week, currentWeek) ? card.week : undefined;

  const add = useMutation({
    mutationFn: (t: string) => queue.createCard(startColumn!.id, t, undefined, week, card),
    onMutate: () => setError(""),
    onSuccess: () => {
      setTitle("");
      onSaved();
    },
    onError: (err) => setError(kanbanErrorText(err, "Couldn't add the subtask")),
  });
  const link = useMutation({
    mutationFn: ({ sub, parent }: { sub: KanbanCard; parent: string | null }) =>
      queue.editCard(sub, { parent_id: parent }),
    onMutate: () => setError(""),
    onSuccess: () => {
      setLinking(false);
      onSaved();
    },
    onError: (err) => setError(kanbanErrorText(err, "Couldn't change the subtasks")),
  });
  // A card that is no one's subtask and has none of its own.
  const linkable = (cards.data ?? []).filter(
    (k) => k.id !== card.id && !k.parent_id && !(k.subtasks?.length ?? 0),
  );
  const submit = () => {
    const t = title.trim();
    if (!t || add.isPending || !startColumn) return;
    add.mutate(t);
  };

  return (
    <section aria-labelledby={headingId} className="grid gap-1.5">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <ListChecks className="h-4 w-4" aria-hidden />
        <h3 id={headingId} className="font-normal">
          Subtasks
        </h3>
        {subtasks.length > 0 && (
          <>
            <span className="font-mono tabular-nums">
              {done}/{subtasks.length}
            </span>
            <ProgressBar done={done} inProgress={inProgress} total={subtasks.length} className="max-w-32" />
          </>
        )}
      </div>
      <div className="grid rounded-lg border border-border bg-muted/15">
        {subtasks.length > 0 && (
          <ul className="grid divide-y divide-border border-b border-border">
            {subtasks.map((s) => (
              <li key={s.id} className="flex items-center gap-1 pl-3 pr-1">
                <StatusIcon status={s.status} />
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
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove ${s.title} from the subtasks`}
                  title="No longer a subtask (the card stays)"
                  className="h-11 w-11 shrink-0 text-muted-foreground hover:text-foreground md:h-8 md:w-8"
                  disabled={link.isPending}
                  onClick={() => link.mutate({ sub: asCard(s, card, cards.data), parent: null })}
                >
                  <Unlink className="h-3.5 w-3.5" aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center gap-1 pl-3 pr-1">
          <Plus className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.stopPropagation();
                submit();
              }
            }}
            placeholder="Add a subtask…"
            aria-label="New subtask's title"
            className="min-h-11 flex-1 border-transparent bg-transparent px-2 text-sm shadow-none focus-visible:border-transparent focus-visible:ring-0 dark:bg-transparent md:min-h-9"
          />
          {title.trim() ? (
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 shrink-0 px-2 text-xs md:min-h-8"
              disabled={add.isPending}
              onClick={submit}
            >
              Add
            </Button>
          ) : linking ? (
            <Select
              open
              onOpenChange={(open) => !open && setLinking(false)}
              onValueChange={(id) => {
                const sub = cards.data?.find((k) => k.id === id);
                if (sub) link.mutate({ sub, parent: card.id });
              }}
            >
              <SelectTrigger className="min-h-11 w-44 shrink-0 text-xs md:min-h-8" aria-label="Card to add as a subtask">
                <SelectValue placeholder={cards.isLoading ? "Loading…" : "Pick a card"} />
              </SelectTrigger>
              <SelectContent>
                {linkable.length === 0 ? (
                  <p className="px-2 py-1.5 text-xs text-muted-foreground">No card on this board can be one.</p>
                ) : (
                  linkable.map((k) => (
                    <SelectItem key={k.id} value={k.id}>
                      <span className="flex items-center gap-2">
                        <StatusIcon status={k.status} />
                        <span className="truncate">{k.title}</span>
                      </span>
                    </SelectItem>
                  ))
                )}
              </SelectContent>
            </Select>
          ) : (
            <>
              {onNewSubtask && (
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11 shrink-0 px-2 text-xs text-muted-foreground hover:text-foreground md:min-h-8"
                  title="Make a new card under this one, with its date, labels and reminders"
                  onClick={() => onNewSubtask(card)}
                >
                  New card
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                className="min-h-11 shrink-0 px-2 text-xs text-muted-foreground hover:text-foreground md:min-h-8"
                title="Put a card of this board under this one"
                onClick={() => setLinking(true)}
              >
                Link a card
              </Button>
            </>
          )}
        </div>
      </div>
      {error && <p className="text-xs text-destructive">{error}</p>}
    </section>
  );
}
