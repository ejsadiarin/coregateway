import { useId, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Bell, BellPlus, Columns3, LayoutTemplate, Pencil, Plus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { HoldToConfirm } from "@/components/ui/hold-to-confirm";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  createKanbanTemplate,
  deleteKanbanTemplate,
  editKanbanTemplate,
  kanbanErrorText,
} from "@/lib/kanban";
import {
  DEFAULT_TIME,
  dayPresets,
  describeOffset,
  maxNewCardReminders,
  sameOffset,
  timedPresets,
} from "@/lib/due-reminders";
import { columnOption } from "@/lib/kanban-columns";
import { cn } from "@/lib/utils";
import type { KanbanColumn, KanbanLabel, KanbanTemplate, KanbanTemplateInput, TemplateReminder } from "@/types/kanban";
import { labelTint } from "./board-logic";
import { CustomOffsetForm } from "./custom-offset-form";
import { LabelDot, LabelPill, StatusIcon } from "./kanban-ui";
import { templatesKey, useBoardTemplates } from "./template-logic";

// TemplatesDialog lists, adds, edits and deletes the board's card
// templates. They take effect online, as they are made rarely.
export function TemplatesDialog({
  boardId,
  open,
  labels,
  columns,
  onClose,
}: {
  boardId: string;
  open: boolean;
  labels: KanbanLabel[];
  columns: KanbanColumn[];
  onClose: () => void;
}) {
  const query = useBoardTemplates(boardId, open);
  // The template being edited, "new" for one being added, or null.
  const [editing, setEditing] = useState<KanbanTemplate | "new" | null>(null);
  const templates = query.data ?? [];

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          setEditing(null);
          onClose();
        }
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Templates</DialogTitle>
          <DialogDescription>
            Starting points for new cards: a title, a description, labels, the column they start in and their reminders. Pick one in New card.
          </DialogDescription>
        </DialogHeader>

        {editing ? (
          <TemplateForm
            key={editing === "new" ? "new" : editing.id}
            boardId={boardId}
            template={editing === "new" ? null : editing}
            labels={labels}
            columns={columns}
            onDone={() => setEditing(null)}
          />
        ) : (
          <>
            {query.isLoading && <div className="h-14 animate-pulse rounded-lg bg-muted" aria-busy="true" />}
            {query.isError && (
              <p className="text-sm text-destructive">{kanbanErrorText(query.error, "Couldn't load the templates")}</p>
            )}
            {query.data && templates.length === 0 && (
              <p className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                No templates yet. Make one for work that starts the same way each time.
              </p>
            )}
            {templates.length > 0 && (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {templates.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => setEditing(t)}
                      aria-label={`Edit template ${t.name}`}
                      className="flex min-h-11 w-full items-start gap-3 px-3 py-2.5 text-left transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:outline-none"
                    >
                      <LayoutTemplate className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                      <span className="grid min-w-0 flex-1 gap-1">
                        <span className="truncate text-sm font-medium">{t.name}</span>
                        <TemplateSummary template={t} columns={columns} />
                      </span>
                      <Pencil className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Button type="button" variant="outline" className="min-h-11 justify-self-start" onClick={() => setEditing("new")}>
              <Plus className="h-4 w-4" aria-hidden />
              New template
            </Button>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

// TemplateSummary is what a template fills in, in a line or two.
export function TemplateSummary({
  template: t,
  columns,
  className,
}: {
  template: KanbanTemplate;
  columns: KanbanColumn[];
  className?: string;
}) {
  const firstLine = t.description.trim().split("\n")[0];
  const column = columns.find((c) => c.id === t.column_id);
  if (!t.title.trim() && !firstLine && t.labels.length === 0 && !column && t.reminders.length === 0) {
    return <span className={cn("text-xs text-muted-foreground", className)}>Empty</span>;
  }
  return (
    <span className={cn("flex min-w-0 flex-wrap items-center gap-1 text-xs text-muted-foreground", className)}>
      {column && (
        <span className="inline-flex items-center gap-1 rounded-full border border-border px-1.5 py-px text-[11px]">
          <Columns3 className="h-3 w-3" aria-hidden />
          {column.name}
        </span>
      )}
      {t.reminders.length > 0 && (
        <span
          className="inline-flex items-center gap-1 rounded-full border border-border px-1.5 py-px text-[11px]"
          title={t.reminders.map((r) => describeOffset(r)).join(", ")}
        >
          <Bell className="h-3 w-3" aria-hidden />
          {t.reminders.length === 1 ? "1 reminder" : `${t.reminders.length} reminders`}
        </span>
      )}
      {t.labels.map((l) => (
        <LabelPill key={l.id} label={l} />
      ))}
      {t.title.trim() && <span className="truncate font-mono text-[11px]">{t.title.trim()}…</span>}
      {!t.title.trim() && firstLine && <span className="truncate">{firstLine}</span>}
    </span>
  );
}

function TemplateForm({
  boardId,
  template,
  labels,
  columns,
  onDone,
}: {
  boardId: string;
  template: KanbanTemplate | null;
  labels: KanbanLabel[];
  columns: KanbanColumn[];
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const id = useId();
  const [name, setName] = useState(template?.name ?? "");
  const [title, setTitle] = useState(template?.title ?? "");
  const [description, setDescription] = useState(template?.description ?? "");
  const [labelIds, setLabelIds] = useState<string[]>(template?.labels.map((l) => l.id) ?? []);
  // "" is any column: the composer's own choice stands.
  const [columnId, setColumnId] = useState(
    template?.column_id && columns.some((c) => c.id === template.column_id) ? template.column_id : "",
  );
  const [reminders, setReminders] = useState<TemplateReminder[]>(template?.reminders ?? []);
  const [error, setError] = useState("");
  const refresh = () => queryClient.invalidateQueries({ queryKey: templatesKey(boardId) });

  const save = useMutation({
    mutationFn: (input: KanbanTemplateInput) =>
      template ? editKanbanTemplate(boardId, template.id, input) : createKanbanTemplate(boardId, input),
    onMutate: () => setError(""),
    onSuccess: () => {
      refresh();
      onDone();
    },
    onError: (err) => setError(kanbanErrorText(err, "Couldn't save the template")),
  });
  const remove = useMutation({
    mutationFn: () => deleteKanbanTemplate(boardId, template!.id),
    onSuccess: () => {
      refresh();
      onDone();
    },
    onError: (err) => setError(kanbanErrorText(err, "Couldn't delete the template")),
  });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (save.isPending) return;
    if (!name.trim()) {
      setError("Give the template a name.");
      return;
    }
    // Labels deleted from the board since are left out.
    const known = labelIds.filter((l) => labels.some((b) => b.id === l));
    save.mutate({
      name: name.trim(),
      title,
      description,
      label_ids: known,
      column_id: columnId || null,
      reminders,
    });
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor={`${id}-name`}>Name</Label>
        <Input
          id={`${id}-name`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Weekly report"
          maxLength={100}
          autoFocus
          className="min-h-11"
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-title`}>Title starts with</Label>
        <Input
          id={`${id}-title`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="[Work] "
          maxLength={500}
          className="min-h-11 font-mono text-sm"
        />
        <p className="text-xs text-muted-foreground">Put in front of what you type. Leave a space at the end if you want one.</p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-description`}>Description</Label>
        <Textarea
          id={`${id}-description`}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={"## Goal\n\n- [ ] First step\n- [ ] Next step"}
          spellCheck={false}
          className="max-h-[40vh] min-h-24 font-mono text-xs leading-relaxed [field-sizing:content]"
        />
      </div>
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">Labels</legend>
        {labels.length === 0 ? (
          <p className="text-xs text-muted-foreground">No labels on this board yet. Add them from Labels.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {labels.map((l) => {
              const on = labelIds.includes(l.id);
              return (
                <button
                  key={l.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setLabelIds((ids) => (on ? ids.filter((x) => x !== l.id) : [...ids, l.id]))}
                  style={on ? labelTint(l) : undefined}
                  className={cn(
                    "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium transition-colors md:min-h-7",
                    !on && "border-dashed border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground",
                  )}
                >
                  <LabelDot label={l} className={on ? undefined : "opacity-50"} />
                  {l.name}
                </button>
              );
            })}
          </div>
        )}
      </fieldset>
      <div className="grid gap-2">
        <Label htmlFor={`${id}-column`}>Column</Label>
        <Select value={columnId || "any"} onValueChange={(v) => setColumnId(v === "any" ? "" : v)}>
          <SelectTrigger id={`${id}-column`} className="min-h-11 w-full sm:w-64 md:min-h-9">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="any">
              <span className="text-muted-foreground">Any column</span>
            </SelectItem>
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
        <p className="text-xs text-muted-foreground">The column a new card starts in. Any column keeps the one New card opened with.</p>
      </div>
      <TemplateReminders value={reminders} onChange={setReminders} />
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex items-center gap-2">
        {template && (
          <HoldToConfirm
            className="mr-auto min-h-11 border-transparent bg-transparent px-3 text-xs text-muted-foreground hover:border-destructive/40 hover:bg-destructive/10 hover:text-destructive data-[holding]:text-destructive md:min-h-9"
            onConfirm={() => remove.mutate()}
            pending={remove.isPending}
          >
            Hold to delete
          </HoldToConfirm>
        )}
        <Button type="button" variant="ghost" className="ml-auto min-h-11 md:min-h-9" onClick={onDone}>
          Back
        </Button>
        <Button type="submit" className="min-h-11 md:min-h-9" disabled={save.isPending}>
          {template ? "Save" : "Add template"}
        </Button>
      </div>
    </form>
  );
}

// Stand-ins for a card's date, for CustomOffsetForm: only their kind counts.
const timedDue = { kind: "at" as const, value: "2000-01-01T12:00" };
const dayDue = { kind: "date" as const, value: "2000-01-01" };

// TemplateReminders picks the reminders a template gives a card, before
// whatever date it gets: "before" ones for a card with a time, "at" ones
// for a card on a day, and one on a range's first day. A card takes those
// that fit its date, so one template can hold both kinds.
function TemplateReminders({
  value,
  onChange,
}: {
  value: TemplateReminder[];
  onChange: (next: TemplateReminder[]) => void;
}) {
  const [custom, setCustom] = useState<"timed" | "day" | null>(null);
  const add = (o: TemplateReminder) => {
    setCustom(null);
    if (!value.some((r) => sameOffset(r, o)) && value.length < maxNewCardReminders) onChange([...value, o]);
  };
  const item = (o: TemplateReminder) => (
    <DropdownMenuItem
      key={describeOffset(o)}
      className="min-h-11 md:min-h-8"
      disabled={value.some((r) => sameOffset(r, o))}
      onSelect={() => add(o)}
    >
      {describeOffset(o)}
    </DropdownMenuItem>
  );
  const timed = value.filter((r) => "minutes" in r).length;
  const days = value.length - timed;

  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">Reminders</legend>
      <div className="flex flex-wrap items-center gap-2">
        {value.map((o) => (
          <span key={describeOffset(o)} className="inline-flex h-11 items-center gap-1 rounded-full border border-border pl-3 pr-1 text-xs md:h-8">
            {describeOffset(o)}
            <button
              type="button"
              aria-label={`Remove “${describeOffset(o)}”`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground hover:text-foreground md:h-6 md:w-6"
              onClick={() => onChange(value.filter((r) => !sameOffset(r, o)))}
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </span>
        ))}
        {value.length < maxNewCardReminders && !custom && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className="h-11 gap-1.5 rounded-full px-3 text-xs font-normal text-muted-foreground hover:text-foreground md:h-8"
              >
                <BellPlus className="h-3.5 w-3.5" aria-hidden />
                {value.length === 0 ? "Add reminder" : "Another"}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="max-h-96 w-64 overflow-y-auto">
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">When the card has a time</DropdownMenuLabel>
              {(timedPresets as TemplateReminder[]).map(item)}
              <DropdownMenuItem className="min-h-11 md:min-h-8" onSelect={() => setCustom("timed")}>
                Custom…
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">When the card is on a day</DropdownMenuLabel>
              {(dayPresets as TemplateReminder[]).map(item)}
              <DropdownMenuItem className="min-h-11 md:min-h-8" onSelect={() => setCustom("day")}>
                Custom…
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">When the card spans days</DropdownMenuLabel>
              {item({ start: DEFAULT_TIME })}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {custom && (
        <CustomOffsetForm due={custom === "timed" ? timedDue : dayDue} onAdd={(o) => add(o as TemplateReminder)} onCancel={() => setCustom(null)} />
      )}
      <p className="text-xs text-muted-foreground">
        {value.length === 0
          ? "Once a new card has a date, these take the place of the usual reminders."
          : timed > 0 && days > 0
            ? "A card with a time takes the “before” ones; a card on a day takes the rest."
            : timed > 0
              ? "These ring for a card with a time. A card on a day gets the usual reminder."
              : "These ring for a card on a day. A card with a time gets the usual reminder."}
      </p>
    </fieldset>
  );
}
