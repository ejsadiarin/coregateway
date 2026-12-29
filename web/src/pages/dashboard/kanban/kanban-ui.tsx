import type { ReactNode } from "react";
import { AlignLeft, CalendarDays, CornerLeftUp, ListChecks, OctagonPause, Plus, Repeat2, TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { statusLabel } from "@/lib/kanban-columns";
import { cn } from "@/lib/utils";
import type { KanbanCard, KanbanColumn, KanbanLabel, KanbanStatus } from "@/types/kanban";
import { isAlarmLabel, labelColor, openBlockers, statusColor } from "./board-logic";

// The Kanban views' small shared marks: a status icon, label pills, a due
// chip, progress, and keyboard hints. Colours come from the theme's
// functional tokens (DESIGN §2), so every scheme follows the switch.

// StatusIcon draws where a card stands: an open ring for Todo, a half-filled
// ring for In progress, a filled disc with a check for Done.
export function StatusIcon({ status, className }: { status: KanbanStatus; className?: string }) {
  return (
    <svg
      viewBox="0 0 14 14"
      aria-hidden
      className={cn("h-3.5 w-3.5 shrink-0", statusColor[status], className)}
      fill="none"
    >
      {status === "todo" && <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.5" />}
      {status === "in_progress" && (
        <>
          <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.5" />
          <path d="M7 3.5a3.5 3.5 0 0 1 0 7z" fill="currentColor" />
        </>
      )}
      {status === "done" && (
        <>
          <circle cx="7" cy="7" r="6.25" fill="currentColor" />
          <path
            d="M4.5 7.2 6.2 8.8 9.5 5.4"
            stroke="var(--background)"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
    </svg>
  );
}

export function LabelDot({
  label,
  className,
}: {
  label: Pick<KanbanLabel, "name" | "color">;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn("h-2 w-2 shrink-0 rounded-full", className)}
      style={{ backgroundColor: labelColor(label) }}
    />
  );
}

// LabelPill is a label on a card: its coloured dot and name in quiet text,
// so labels sort cards without outshouting status and dues.
// LabelPill is a label on a card. Quiet by default (a dot and the name);
// outlined on the Kanban's own cards, where a label is something to scan
// for: its colour rings it, so a red "urgent" reads at a glance.
export function LabelPill({ label, outlined, className }: { label: KanbanLabel; outlined?: boolean; className?: string }) {
  if (outlined) {
    const c = labelColor(label);
    // An alarm label (urgent, blocker, or one set to red) is filled, so it
    // reads before anything else on the card.
    const alarm = isAlarmLabel(label);
    return (
      <span
        className={cn(
          "inline-flex h-5 min-w-0 max-w-full items-center rounded-full border px-1.5 text-[11px] font-medium leading-none",
          alarm && "border-destructive bg-destructive font-semibold text-destructive-foreground",
          className,
        )}
        style={
          alarm
            ? undefined
            : {
                color: c,
                borderColor: `color-mix(in srgb, ${c} 60%, transparent)`,
                backgroundColor: `color-mix(in srgb, ${c} 12%, transparent)`,
              }
        }
      >
        <span className="truncate">{label.name}</span>
      </span>
    );
  }
  return (
    <span className={cn("inline-flex h-5 min-w-0 max-w-full items-center gap-1.5 text-[11px] leading-none text-muted-foreground", className)}>
      <LabelDot label={label} className="h-1.5 w-1.5" />
      <span className="truncate">{label.name}</span>
    </span>
  );
}

// MetaChip is one fact about a card in its meta row: an icon and short
// text, unboxed. Only a tone (overdue, carried over) brings colour.
export function MetaChip({
  icon,
  children,
  tone,
  title,
}: {
  icon: ReactNode;
  children?: ReactNode;
  tone?: "danger" | "warning";
  title?: string;
}) {
  return (
    <span
      title={title}
      className={cn(
        "inline-flex h-5 items-center gap-1 font-mono text-[11px] tabular-nums leading-none text-muted-foreground",
        tone === "danger" && "text-destructive",
        tone === "warning" && "text-[var(--chart-4)]",
      )}
    >
      {icon}
      {children}
    </span>
  );
}

// dueShort drops the "Due " lead the editor's label carries: on a card the
// calendar icon says it.
const dueShort = (text: string) => text.replace(/^Due /, "");

export function DueChip({ text, short, overdue }: { text: string; short?: string; overdue: boolean }) {
  return (
    <MetaChip
      icon={<CalendarDays className="h-3 w-3" aria-hidden />}
      tone={overdue ? "danger" : undefined}
      title={text}
    >
      {short ?? dueShort(text)}
    </MetaChip>
  );
}

export function CarriedChip({ times }: { times: number }) {
  return (
    <MetaChip
      icon={<Repeat2 className="h-3 w-3" aria-hidden />}
      tone="warning"
      title={`Carried over ${times === 1 ? "once" : `${times} times`}`}
    >
      ×{times}
    </MetaChip>
  );
}

export function NotesChip() {
  return <MetaChip icon={<AlignLeft className="h-3 w-3" aria-hidden />} title="Has a description" />;
}

// SubtasksChip is how far a card's subtasks have got: done of all.
export function SubtasksChip({ card }: { card: KanbanCard }) {
  const all = card.subtasks ?? [];
  const done = all.filter((s) => s.status === "done").length;
  return (
    <MetaChip
      icon={<ListChecks className="h-3 w-3" aria-hidden />}
      title={`${done} of ${all.length} subtask${all.length === 1 ? "" : "s"} done`}
    >
      {done}/{all.length}
    </MetaChip>
  );
}

// BlockedIcon marks a card that waits for another.
export function BlockedIcon({ className }: { className?: string }) {
  return <OctagonPause className={cn("h-3.5 w-3.5", className)} aria-hidden />;
}

// BlockedChip says a card still waits for others, and for which.
export function BlockedChip({ card }: { card: KanbanCard }) {
  const open = openBlockers(card);
  if (open.length === 0) return null;
  return (
    <MetaChip icon={<BlockedIcon className="h-3 w-3" />} tone="danger" title={`Blocked by ${open.map((b) => b.title).join(", ")}`}>
      {open.length > 1 ? open.length : null}
    </MetaChip>
  );
}

// ParentChip names the card a subtask sits under.
export function ParentChip({ title }: { title: string }) {
  return (
    <MetaChip icon={<CornerLeftUp className="h-3 w-3" aria-hidden />} title={`Subtask of ${title}`}>
      <span className="max-w-[12rem] truncate">{title}</span>
    </MetaChip>
  );
}

// ProgressRing is a small ring filled to done / total.
export function ProgressRing({ done, total, className }: { done: number; total: number; className?: string }) {
  const r = 6;
  const c = 2 * Math.PI * r;
  const part = total === 0 ? 0 : done / total;
  return (
    <svg viewBox="0 0 16 16" aria-hidden className={cn("h-4 w-4 shrink-0 -rotate-90", className)} fill="none">
      <circle cx="8" cy="8" r={r} stroke="var(--border)" strokeWidth="2" />
      <circle
        cx="8"
        cy="8"
        r={r}
        stroke="var(--chart-2)"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray={`${c * part} ${c}`}
      />
    </svg>
  );
}

// ProgressBar is a hairline split into done, in progress, and the rest.
export function ProgressBar({
  done,
  inProgress,
  total,
  className,
}: {
  done: number;
  inProgress: number;
  total: number;
  className?: string;
}) {
  const pct = (n: number) => (total === 0 ? 0 : (n / total) * 100);
  return (
    <span aria-hidden className={cn("flex h-1 w-full overflow-hidden rounded-full bg-border", className)}>
      <span className="h-full bg-[var(--chart-2)]" style={{ width: `${pct(done)}%` }} />
      <span className="h-full bg-[var(--chart-4)]" style={{ width: `${pct(inProgress)}%` }} />
    </span>
  );
}

// BoardMark is a board's small square mark, its initial, as a project's
// icon in a tracker.
export function BoardMark({ name, className }: { name?: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-muted font-mono text-[11px] font-semibold text-foreground",
        className,
      )}
    >
      {name?.trim().charAt(0).toUpperCase() ?? ""}
    </span>
  );
}

// CardChips is a card's facts as chips: the card it is a subtask of, its
// labels, how far its subtasks have got, then due, carried over,
// description, and a column gone. Empty, it renders nothing.
export function CardChips({
  card,
  due,
  carried,
  labels = true,
  className,
}: {
  card: KanbanCard;
  due: { text: string; short?: string; overdue: boolean } | null;
  carried: number;
  // The List view leaves labels to their own slot.
  labels?: boolean;
  className?: string;
}) {
  const notes = card.description.trim() !== "";
  const shown = labels && card.labels.length > 0;
  const subtasks = (card.subtasks?.length ?? 0) > 0;
  const parent = card.parent_id && card.parent ? card.parent.title : "";
  const blocked = openBlockers(card).length > 0;
  if (!due && !blocked && carried === 0 && !notes && !card.column_gone && !shown && !subtasks && !parent) return null;
  return (
    <span className={cn("flex flex-wrap items-center gap-x-2 gap-y-1", className)} aria-hidden>
      {blocked && <BlockedChip card={card} />}
      {parent && <ParentChip title={parent} />}
      {shown && card.labels.map((l) => <LabelPill key={l.id} label={l} outlined />)}
      {subtasks && <SubtasksChip card={card} />}
      {due && <DueChip text={due.text} short={due.short} overdue={due.overdue} />}
      {carried > 0 && <CarriedChip times={carried} />}
      {notes && <NotesChip />}
      {card.column_gone && (
        <MetaChip icon={<TriangleAlert className="h-3 w-3" aria-hidden />} tone="danger">
          Column gone
        </MetaChip>
      )}
    </span>
  );
}

// ColumnHeading is a column's header row, on the board and in the List
// view alike: its status, name, card count, add button, and menu.
export function ColumnHeading({
  column,
  count,
  heading: Heading,
  onAddCard,
  menu,
  overdue = 0,
}: {
  column: KanbanColumn;
  count: number;
  heading: "h2" | "h3";
  onAddCard?: () => void;
  menu?: ReactNode;
  // How many of its cards are past due: said beside the count.
  overdue?: number;
}) {
  return (
    <>
      <StatusIcon status={column.status} />
      <Heading className="min-w-0 truncate text-[13px] font-semibold">{column.name}</Heading>
      <span className="font-mono text-xs tabular-nums text-muted-foreground" title={statusLabel[column.status]}>
        {count}
      </span>
      {overdue > 0 && (
        <span className="font-mono text-[11px] tabular-nums text-destructive" title={`${overdue} overdue`}>
          · {overdue} overdue
        </span>
      )}
      <span className="flex-1" />
      {onAddCard && (
        <Button
          variant="ghost"
          size="icon"
          className="h-11 w-11 text-muted-foreground hover:text-foreground md:h-7 md:w-7"
          aria-label={`Add a card to ${column.name}`}
          onClick={onAddCard}
        >
          <Plus className="h-4 w-4" aria-hidden />
        </Button>
      )}
      {menu}
    </>
  );
}
