import { useId, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import ReactMarkdown from "react-markdown";
import { Archive, BellPlus, ChevronRight, Plus, Unlink } from "lucide-react";

import { Button } from "@/components/ui/button";
import { HoldToConfirm } from "@/components/ui/hold-to-confirm";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useOutbox } from "@/contexts/outbox-context";
import { useUserTimezone } from "@/hooks/use-user-timezone";
import { fetchKanbanReminders, kanbanErrorText } from "@/lib/kanban";
import { columnOption, statusLabel } from "@/lib/kanban-columns";
import { describeSchedule, dueReminderTime, formatDay, reminderStatus, toInputValue, wallNowIn } from "@/lib/kanban-schedule";
import { markdownProseClass } from "@/lib/markdown";
import { cn } from "@/lib/utils";
import { isPastWeek, weekLabel, weekOptions } from "@/lib/weeks";
import type { KanbanCard, KanbanCardEdit, KanbanColumn, KanbanDue, KanbanLabel, KanbanReminder } from "@/types/kanban";
import { ReminderForm } from "./reminders";
import { withQueuedReminders } from "./reminders-outbox";
import { useKanbanQueue } from "./use-kanban-queue";
import { useRemindersQueue } from "./use-reminders-queue";
import { timeAgo } from "./board-logic";
import { Kbd, LabelDot, StatusIcon } from "./kanban-ui";

// CardEditor opens a card in a side panel, as an issue opens in a tracker:
// its title and description to write in, its properties beside them. The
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
}) {
  const initialPlan = card?.week === null ? "backlog" : (card?.week ?? "");
  const [plan, setPlan] = useState(initialPlan);
  // A card in a past week stays in its record.
  const planLocked = isPastWeek(card?.week, currentWeek);
  const [title, setTitle] = useState(card?.title ?? "");
  const [description, setDescription] = useState(card?.description ?? "");
  const initialDue = dueFields(card?.due ?? null);
  const [dueKind, setDueKind] = useState(initialDue.kind);
  const [dueValue, setDueValue] = useState(initialDue.value);
  const [dueError, setDueError] = useState("");
  const [error, setError] = useState("");
  const formId = useId();

  const queue = useKanbanQueue(boardId, columns);
  const done = () => {
    onSaved();
    onClose();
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
    setDueError(
      dueKind === "none" || dueValue
        ? ""
        : dueKind === "date"
          ? "Pick a day, or choose No due."
          : "Pick a day and time, or choose No due.",
    );
    if (!t || (dueKind !== "none" && !dueValue)) return null;
    const edit: KanbanCardEdit = {};
    if (t !== card.title) edit.title = t;
    if (description !== card.description) edit.description = description;
    if (dueKind !== initialDue.kind || dueValue !== initialDue.value) {
      edit.due = dueKind === "none" ? null : dueKind === "date" ? { date: dueValue } : { at: dueValue };
    }
    if (currentWeek && plan !== initialPlan) edit.week = plan === "backlog" ? null : plan;
    return edit;
  };

  const save = () => {
    if (saveMutation.isPending) return;
    const edit = pendingEdit();
    if (!edit) return;
    if (Object.keys(edit).length === 0) {
      onClose();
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

  return (
    <Sheet open={card !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 sm:max-w-3xl"
        onKeyDown={(e) => {
          // Cmd/Ctrl+Enter saves from anywhere in the panel.
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            save();
          }
        }}
      >
        <SheetTitle className="sr-only">Edit card</SheetTitle>
        <SheetDescription className="sr-only">
          Status: {card ? statusLabel[card.status] : ""}, from its column.
        </SheetDescription>

        <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border pl-4 pr-12 md:pl-6">
          <p className="flex min-w-0 flex-1 items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            <span className="truncate">{boardName ?? "Board"}</span>
            <ChevronRight className="h-3 w-3 shrink-0" aria-hidden />
            {card && <StatusIcon status={card.status} className="h-3 w-3" />}
            <span className="truncate">{column?.name ?? "Card"}</span>
          </p>
          <Button
            type="button"
            variant="ghost"
            className="h-11 text-muted-foreground hover:text-foreground md:h-8"
            disabled={saveMutation.isPending}
            onClick={handleArchive}
          >
            <Archive className="h-4 w-4" aria-hidden />
            Archive
          </Button>
          <HoldToConfirm
            className="min-h-11 border-transparent bg-transparent px-3 text-xs text-muted-foreground hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive data-[holding]:text-destructive md:min-h-8"
            onConfirm={() => deleteMutation.mutate()}
            pending={deleteMutation.isPending}
          >
            Hold to delete
          </HoldToConfirm>
        </header>

        {/* Not a form: the reminders inside hold forms of their own. */}
        <div className="grid min-h-0 flex-1 overflow-y-auto md:grid-cols-[minmax(0,1fr)_260px]">
          <div className="grid content-start gap-5 p-4 md:p-6">
            <div className="grid gap-1">
              <Label htmlFor={`${formId}-title`} className="sr-only">
                Title
              </Label>
              <Input
                id={`${formId}-title`}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    save();
                  }
                }}
                placeholder="Card title"
                className="-mx-2 h-auto min-h-11 border-transparent bg-transparent px-2 text-xl font-semibold tracking-tight shadow-none hover:border-border focus-visible:border-border dark:bg-transparent md:text-2xl"
              />
            </div>

            <Tabs defaultValue="write" className="grid gap-2">
              <div className="flex items-center justify-between">
                <Label htmlFor={`${formId}-description`} className="text-sm text-muted-foreground">
                  Description
                </Label>
                <TabsList className="h-8">
                  <TabsTrigger value="write" className="text-xs">
                    Write
                  </TabsTrigger>
                  <TabsTrigger value="preview" className="text-xs">
                    Preview
                  </TabsTrigger>
                </TabsList>
              </div>
              <TabsContent value="write" className="mt-0">
                <Textarea
                  id={`${formId}-description`}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Add notes, links, `commands`… Markdown works."
                  spellCheck={false}
                  className="min-h-56 font-mono text-xs leading-relaxed"
                />
              </TabsContent>
              <TabsContent value="preview" className="mt-0">
                <div className={cn("min-h-56 rounded-md border border-border p-3", markdownProseClass)}>
                  {description.trim() === "" ? (
                    <p className="text-xs text-muted-foreground">Nothing to preview yet.</p>
                  ) : (
                    <ReactMarkdown>{description}</ReactMarkdown>
                  )}
                </div>
              </TabsContent>
            </Tabs>

            {error && <p className="text-sm text-destructive">{error}</p>}
            {card && (
              <CardReminders
                card={card}
                due={dueKind === "none" || !dueValue ? null : { kind: dueKind, value: dueValue }}
              />
            )}
          </div>

          <aside
            aria-label="Properties"
            className="grid content-start gap-4 border-t border-border bg-muted/15 p-4 md:border-l md:border-t-0 md:p-5"
          >
            <Property label="Column" htmlFor={`${formId}-column`}>
              <Select value={card?.column_id} onValueChange={onMove}>
                <SelectTrigger id={`${formId}-column`} className="min-h-11 md:min-h-9">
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
              <Property label="Week" htmlFor={`${formId}-week`}>
                <Select value={plan} onValueChange={setPlan} disabled={planLocked}>
                  <SelectTrigger id={`${formId}-week`} className="min-h-11 md:min-h-9">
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
                {planLocked && <p className="text-xs text-muted-foreground">In a past week, which stays as it was.</p>}
              </Property>
            )}

            <Property label="Due" htmlFor={`${formId}-due-kind`}>
              <Select
                value={dueKind}
                onValueChange={(v) => {
                  const kind = v as DueKind;
                  // Keep the day already picked; a new time starts at 09:00.
                  const day = dueValue.slice(0, 10);
                  setDueValue(
                    kind === "date" ? day : kind === "at" && day ? `${day}T${dueValue.slice(11, 16) || "09:00"}` : "",
                  );
                  setDueKind(kind);
                  setDueError("");
                }}
              >
                <SelectTrigger id={`${formId}-due-kind`} className="min-h-11 md:min-h-9">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No due</SelectItem>
                  <SelectItem value="date">Date</SelectItem>
                  <SelectItem value="at">Date and time</SelectItem>
                </SelectContent>
              </Select>
              {dueKind !== "none" && (
                <>
                  <Label htmlFor={`${formId}-due-value`} className="sr-only">
                    {dueKind === "date" ? "Day" : "Day and time, in your timezone"}
                  </Label>
                  <Input
                    id={`${formId}-due-value`}
                    type={dueKind === "date" ? "date" : "datetime-local"}
                    value={dueValue}
                    onChange={(e) => setDueValue(e.target.value)}
                    aria-invalid={dueError ? true : undefined}
                    className="min-h-11 font-mono text-xs tabular-nums md:min-h-9"
                  />
                </>
              )}
              {dueError && <p className="text-xs text-destructive">{dueError}</p>}
            </Property>

            <fieldset className="grid gap-1.5">
              <legend className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                Labels
              </legend>
              {labels.length === 0 ? (
                <p className="text-xs leading-relaxed text-muted-foreground">
                  No labels on this board yet. Add them from Labels in the board's header.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {labels.map((l) => {
                    const on = applied.has(l.id);
                    return (
                      <button
                        key={l.id}
                        type="button"
                        aria-pressed={on}
                        disabled={labelMutation.isPending}
                        onClick={() => labelMutation.mutate({ label: l, on: !on })}
                        className={cn(
                          "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-2.5 text-xs transition-colors disabled:opacity-60 md:min-h-7",
                          on
                            ? "border-foreground/30 bg-muted text-foreground"
                            : "border-border text-muted-foreground hover:border-foreground/20 hover:text-foreground",
                        )}
                      >
                        <LabelDot name={l.name} />
                        {l.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </fieldset>

            {card && card.created_at && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-border pt-3 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                <dt>Created</dt>
                <dd className="text-right tabular-nums">{ago(card.created_at)}</dd>
                <dt>Updated</dt>
                <dd className="text-right tabular-nums">{ago(card.updated_at)}</dd>
              </dl>
            )}
          </aside>
        </div>

        <footer className="flex shrink-0 items-center justify-end gap-2 border-t border-border px-4 py-3 md:px-6">
          <span className="mr-auto hidden items-center gap-1 text-xs text-muted-foreground md:flex">
            <Kbd>⌘</Kbd>
            <Kbd>Enter</Kbd>
            to save
          </span>
          <Button type="button" variant="ghost" className="min-h-11 md:min-h-9" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" className="min-h-11 md:min-h-9" disabled={saveMutation.isPending} onClick={save}>
            Save
          </Button>
        </footer>
      </SheetContent>
    </Sheet>
  );
}

// Property is one row of the card's properties: a mono micro-label over its
// control (DESIGN §3).
function Property({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label
        htmlFor={htmlFor}
        className="font-mono text-[10px] font-normal uppercase tracking-[0.18em] text-muted-foreground"
      >
        {label}
      </Label>
      {children}
    </div>
  );
}

// ago is how long ago a time was, for the properties' footer.
const ago = (at: string) => timeAgo(at, new Date()) || "—";

type DueKind = "none" | "date" | "at";

// dueFields splits a due into the editor's kind and input value.
function dueFields(due: KanbanDue | null): { kind: DueKind; value: string } {
  if (!due) return { kind: "none", value: "" };
  return "at" in due ? { kind: "at", value: toInputValue(due.at) } : { kind: "date", value: due.date };
}

// EditorDue is the due as the editor shows it, saved or not.
type EditorDue = { kind: "date" | "at"; value: string };

// CardReminders is the card's reminders: those on it, "remind me at due",
// and adding one. It sits apart from the card's Save, which it doesn't wait
// for. A reminder at due is on the due as the editor shows it (even before
// Save), on its day at a time the owner picks: the due's own time, or 09:00
// for a day.
function CardReminders({ card, due }: { card: KanbanCard; due: EditorDue | null }) {
  const queryClient = useQueryClient();
  const outbox = useOutbox();
  const queue = useRemindersQueue();
  const [adding, setAdding] = useState(false);
  // The time picked for a reminder at due, while that row is open.
  const [dueTime, setDueTime] = useState<string | null>(null);
  const [error, setError] = useState("");
  const headingId = useId();
  const remindersQuery = useQuery({
    queryKey: ["kanban", "reminders", "card", card.id],
    queryFn: () => fetchKanbanReminders(card.id),
  });
  const timezoneQuery = useUserTimezone();
  // Every reminders list, the reminders page's included.
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["kanban", "reminders"] });

  const atDueMutation = useMutation({
    mutationFn: (at: string) => queue.create({ message: "", schedule: { kind: "once", at }, card }),
    onMutate: () => setError(""),
    onSuccess: () => {
      setDueTime(null);
      refresh();
    },
    onError: (err) => setError(kanbanErrorText(err, "Couldn't add the reminder")),
  });
  const dueDay = due?.value.slice(0, 10) ?? "";
  const remindAt = due && dueTime ? `${dueDay}T${dueTime}` : "";
  const zone = timezoneQuery.data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const remindAtPassed = remindAt !== "" && remindAt <= wallNowIn(new Date(), zone);
  const addAtDue = () => {
    if (!remindAt) return;
    if (remindAtPassed) {
      setError("That time on the due day has passed. Pick a later time.");
      return;
    }
    atDueMutation.mutate(remindAt);
  };
  const detachMutation = useMutation({
    mutationFn: (reminder: KanbanReminder) => queue.edit(reminder, { card_id: null }),
    onMutate: () => setError(""),
    onSuccess: refresh,
    onError: (err) => setError(kanbanErrorText(err, "Couldn't detach the reminder")),
  });
  const year = new Date().getFullYear();
  const reminders = withQueuedReminders(remindersQuery.data, outbox.items, card.id) ?? [];

  return (
    <section aria-labelledby={headingId} className="grid gap-3 border-t border-border pt-5">
      <div className="flex items-center justify-between gap-2">
        <h3 id={headingId} className="text-sm text-muted-foreground">
          Reminders
        </h3>
        {!adding && dueTime === null && (
          <div className="flex gap-1">
            {due && (
              <Button
                type="button"
                variant="ghost"
                className="min-h-11 text-xs md:min-h-8"
                onClick={() => {
                  setError("");
                  setDueTime(dueReminderTime(due));
                }}
              >
                <BellPlus className="h-3.5 w-3.5" aria-hidden />
                Due reminder
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 text-xs md:min-h-8"
              onClick={() => setAdding(true)}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              Add reminder
            </Button>
          </div>
        )}
      </div>
      {due && dueTime !== null && (
        <form
          className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2 pl-3"
          onSubmit={(e) => {
            e.preventDefault();
            addAtDue();
          }}
        >
          <Label htmlFor={`${headingId}-due-time`} className="text-sm font-normal">
            Remind on {formatDay(dueDay, year)} at
          </Label>
          <Input
            id={`${headingId}-due-time`}
            type="time"
            required
            value={dueTime}
            onChange={(e) => {
              setDueTime(e.target.value);
              setError("");
            }}
            aria-invalid={remindAtPassed ? true : undefined}
            className="min-h-11 w-32 font-mono tabular-nums md:min-h-8"
          />
          <div className="ml-auto flex gap-1">
            <Button
              type="button"
              variant="ghost"
              className="min-h-11 text-xs md:min-h-8"
              onClick={() => {
                setDueTime(null);
                setError("");
              }}
            >
              Cancel
            </Button>
            <Button type="submit" className="min-h-11 text-xs md:min-h-8" disabled={atDueMutation.isPending || !dueTime}>
              Add
            </Button>
          </div>
        </form>
      )}
      {remindersQuery.isLoading && <div className="h-11 animate-pulse rounded bg-muted" aria-busy="true" />}
      {reminders.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {reminders.map((r) => (
            <li key={r.id} className="flex items-center gap-2 py-1.5 pl-3 pr-1">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm">{r.message}</p>
                <p className="font-mono text-[10px] uppercase tabular-nums tracking-[0.18em] text-muted-foreground">
                  {describeSchedule(r.schedule)} · {reminderStatus(r, year).text}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                className="min-h-11 text-xs md:min-h-8"
                disabled={detachMutation.isPending}
                onClick={() => detachMutation.mutate(r)}
              >
                <Unlink className="h-3.5 w-3.5" aria-hidden />
                Detach
              </Button>
            </li>
          ))}
        </ul>
      )}
      {remindersQuery.data && reminders.length === 0 && !adding && dueTime === null && (
        <p className="text-xs leading-relaxed text-muted-foreground">
          None yet. Reminders on a card stay quiet while it's Done or archived.
        </p>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {adding && (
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
      )}
    </section>
  );
}
