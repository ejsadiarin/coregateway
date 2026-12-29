import type React from "react";

import { statusLabel } from "@/lib/kanban-columns";
import type { KanbanCard, KanbanColumn, KanbanLabel, KanbanLabelColor, KanbanLinkedCard, KanbanStatus } from "@/types/kanban";

// The board views' plain logic, apart from their components: moves, a
// card's accessible name, and the colours and words of its marks.

// Move puts a card in a column, at its slot among that column's cards.
export type Move = { cardId: string; columnId: string; index: number };

// DueLabel is how a card shows its due on the board.
// text is the full due, for names and titles; short is how a chip shows it
// ("Today", "Thu"), when the caller knows today.
export type DueLabel = { text: string; short?: string; overdue: boolean };

// keyboardMove is the move Alt + an arrow key asks of the focused card:
// up/down within its column, left/right to the neighbouring column at the
// same height (the List view's previous or next group). Null for any other
// key, or past an edge.
export function keyboardMove(e: React.KeyboardEvent, card: KanbanCard, columns: KanbanColumn[]): Move | null {
  if (!e.altKey) return null;
  const col = columns.findIndex((c) => c.id === card.column_id);
  const index = (columns[col]?.cards ?? []).findIndex((k) => k.id === card.id);
  const target =
    e.key === "ArrowUp"
      ? { col, index: index - 1 }
      : e.key === "ArrowDown"
        ? { col, index: index + 1 }
        : e.key === "ArrowLeft"
          ? { col: col - 1, index }
          : e.key === "ArrowRight"
            ? { col: col + 1, index }
            : null;
  if (!target || target.index < 0 || !columns[target.col]) return null;
  return { cardId: card.id, columnId: columns[target.col].id, index: target.index };
}

// cardLabel is a card's accessible name on a board or list: its title and
// everything its marks show.
export function cardLabel(card: KanbanCard, due: DueLabel | null, carried: number): string {
  return [
    card.title,
    statusLabel[card.status],
    due && `${due.text}${due.overdue ? ", overdue" : ""}`,
    openBlockers(card).length > 0 && `blocked by ${openBlockers(card).map((b) => b.title).join(", ")}`,
    carried > 0 && `carried over ${carried === 1 ? "once" : `${carried} times`}`,
    card.labels.length > 0 && `labels ${card.labels.map((l) => l.name).join(", ")}`,
    card.column_gone && "its column was deleted, so it is in the first column",
  ]
    .filter(Boolean)
    .join(", ");
}

// openBlockers are the cards still in this one's way: not done, not
// archived. A done card waits for nothing.
export function openBlockers(card: Pick<KanbanCard, "status" | "blocked_by">): KanbanLinkedCard[] {
  if (card.status === "done") return [];
  return (card.blocked_by ?? []).filter((b) => b.status !== "done" && !b.archived);
}

// waitsFor reports whether card waits for target, straight or through other
// cards: target can't then be made to wait for card.
export function waitsFor(card: string, target: string, cards: KanbanCard[]): boolean {
  const byId = new Map(cards.map((k) => [k.id, k]));
  const seen = new Set<string>();
  const next = [card];
  while (next.length) {
    const id = next.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const b of byId.get(id)?.blocked_by ?? []) {
      if (b.id === target) return true;
      next.push(b.id);
    }
  }
  return false;
}

// statusColor is each status's functional colour: Todo stays neutral, In
// progress is the warning amber, Done the success green.
export const statusColor: Record<KanbanStatus, string> = {
  todo: "text-muted-foreground",
  in_progress: "text-[var(--chart-4)]",
  done: "text-[var(--chart-2)]",
};

// A label's dot takes one of the theme's chart colours, picked from its name
// so a label keeps its colour everywhere it shows.
const labelColors = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)"];

// Labels that mean "now" (urgent, blocker, ASAP…) are suggested the danger
// colour instead of a hashed one, so they stand out on a board at a glance.
const alarmLabel = /^(urgent|critical|blocker|blocking|asap|high[ -]?priority|p0|important)$/;

// swatchColor is the CSS colour of a label swatch, from the theme's tokens.
export const swatchColor: Record<KanbanLabelColor, string> = {
  "chart-1": "var(--chart-1)",
  "chart-2": "var(--chart-2)",
  "chart-3": "var(--chart-3)",
  "chart-4": "var(--chart-4)",
  "chart-5": "var(--chart-5)",
  danger: "var(--destructive)",
  neutral: "var(--muted-foreground)",
  orange: "var(--label-orange)",
  yellow: "var(--label-yellow)",
  green: "var(--label-green)",
  teal: "var(--label-teal)",
  blue: "var(--label-blue)",
  purple: "var(--label-purple)",
  pink: "var(--label-pink)",
};

// labelColor is a label's colour: the swatch its owner picked, else
// automatic (autoLabelColor).
export function labelColor(label: Pick<KanbanLabel, "name" | "color">): string {
  return label.color ? swatchColor[label.color] : autoLabelColor(label.name);
}

// isAlarmLabel says a label means "now": an urgent-like name, or the
// red (danger) swatch picked for it. The board fills these in, so they
// stand apart from labels that only happen to be reddish.
export function isAlarmLabel(label: Pick<KanbanLabel, "name" | "color">): boolean {
  return label.color === "danger" || (!label.color && alarmLabel.test(label.name.trim().toLowerCase()));
}

// autoLabelColor is a label's colour while it has none picked: red for
// urgent-like names, else its name hashed onto the chart colours.
export function autoLabelColor(name: string): string {
  if (alarmLabel.test(name.trim().toLowerCase())) return "var(--destructive)";
  let h = 0;
  for (const ch of name.toLowerCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return labelColors[h % labelColors.length];
}

// The colours the menu offers, around the colour wheel. Labels set to a
// theme colour (chart-1..5) before these hues keep it, shown as it is.
export const swatches: { color: KanbanLabelColor; name: string }[] = [
  { color: "danger", name: "Red" },
  { color: "orange", name: "Orange" },
  { color: "yellow", name: "Yellow" },
  { color: "green", name: "Green" },
  { color: "teal", name: "Teal" },
  { color: "blue", name: "Blue" },
  { color: "purple", name: "Purple" },
  { color: "pink", name: "Pink" },
  { color: "neutral", name: "Grey" },
];

// feedColor is a calendar feed's colour: the one picked, else one from its
// name, the way an unpicked label's is.
export const feedColor = (f: { name: string; color?: KanbanLabelColor | null }) =>
  f.color ? swatchColor[f.color] : autoLabelColor(f.name);

// labelTint colours a label's pill by its colour: a faint fill, the colour
// at about 40% for the border, and the colour itself for the text (DESIGN §4).
export function labelTint(label: Pick<KanbanLabel, "name" | "color">): React.CSSProperties {
  const c = labelColor(label);
  return {
    color: c,
    borderColor: `color-mix(in srgb, ${c} 40%, transparent)`,
    backgroundColor: `color-mix(in srgb, ${c} 12%, transparent)`,
  };
}

// progressText says how far along: "3 of 8 done · 38%".
export function progressText(done: number, total: number): string {
  if (total === 0) return "No cards";
  return `${done} of ${total} done · ${Math.round((done / total) * 100)}%`;
}

// Progress is how far along a set of cards is.
export interface Progress {
  done: number;
  inProgress: number;
  total: number;
}

export function progressOf(cards: Pick<KanbanCard, "status">[]): Progress {
  return {
    done: cards.filter((k) => k.status === "done").length,
    inProgress: cards.filter((k) => k.status === "in_progress").length,
    total: cards.length,
  };
}

// timeAgo is how long ago a time was: "5 minutes ago", or short ("5m") for
// a dense row. Empty for a time it can't read (a record still waiting to
// send).
export function timeAgo(at: string, now: Date, short = false): string {
  const then = new Date(at);
  if (!at || Number.isNaN(then.getTime())) return "";
  const s = Math.max(0, Math.floor((now.getTime() - then.getTime()) / 1000));
  const [n, unit] =
    s < 60
      ? [s, "second"]
      : s < 3600
        ? [Math.floor(s / 60), "minute"]
        : s < 86400
          ? [Math.floor(s / 3600), "hour"]
          : s < 86400 * 30
            ? [Math.floor(s / 86400), "day"]
            : s < 86400 * 365
              ? [Math.floor(s / (86400 * 30)), "month"]
              : [Math.floor(s / (86400 * 365)), "year"];
  if (short) return `${n}${unit === "month" ? "mo" : unit[0]}`;
  return `${n} ${unit}${n === 1 ? "" : "s"} ago`;
}

// defaultBoardHint says what being the default board does, wherever it's set.
export const defaultBoardHint = "Listed first, shown on Home, and the Feed's New card picks it first";

// defaultBoardOf is the owner's default board: the one marked so, else the
// only board when there is just one.
export function defaultBoardOf<B extends { id: string; default?: boolean }>(boards: readonly B[] | undefined): B | undefined {
  if (!boards) return undefined;
  return boards.find((b) => b.default) ?? (boards.length === 1 ? boards[0] : undefined);
}

// defaultFirst puts the default board (by defaultBoardOf) at the top,
// leaving the rest in their order.
export function defaultFirst<B extends { id: string; default?: boolean }>(boards: readonly B[]): B[] {
  const d = defaultBoardOf(boards);
  return d ? [d, ...boards.filter((b) => b.id !== d.id)] : [...boards];
}

// A board is laid out as columns, as a list, as a graph of which card waits
// for which, or as a calendar of its cards by due date; the choice is kept on this device and
// This week follows it (a graph or calendar there reads as Board).
export type View = "board" | "list" | "graph" | "calendar";
const viewKey = "kanban-view";

// initialView is the view a board opens in: the one the user last picked
// on this device, else List on a phone (narrower than Tailwind's md) and
// Board on anything wider.
export function initialView(saved: string | null, phone: boolean): View {
  if (saved === "list" || saved === "board" || saved === "calendar" || saved === "graph") return saved;
  return phone ? "list" : "board";
}

export function readView(): View {
  const phone = typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
  try {
    return initialView(localStorage.getItem(viewKey), phone);
  } catch {
    return initialView(null, phone);
  }
}

export function saveView(view: View) {
  try {
    localStorage.setItem(viewKey, view);
  } catch {
    // A private window may refuse storage; the view still changes.
  }
}

// Subtasks on the board's columns (coregateway#187): hidden, inside their
// parent, until shown; a choice kept on this device.
const subtasksKey = "kanban.subtasks";

export function readShowSubtasks(): boolean {
  try {
    return localStorage.getItem(subtasksKey) === "shown";
  } catch {
    return false;
  }
}

export function saveShowSubtasks(show: boolean) {
  try {
    localStorage.setItem(subtasksKey, show ? "shown" : "hidden");
  } catch {
    // A private window may refuse storage; the choice still applies.
  }
}

// The calendars show a month or one week (coregateway#151): a choice kept
// on this device, a month until changed.
export type CalendarMode = "month" | "week";
const calendarModeKey = "calendar-mode";

export function readCalendarMode(): CalendarMode {
  try {
    return localStorage.getItem(calendarModeKey) === "week" ? "week" : "month";
  } catch {
    return "month";
  }
}

export function saveCalendarMode(mode: CalendarMode) {
  try {
    localStorage.setItem(calendarModeKey, mode);
  } catch {
    // A private window may refuse storage; the mode still changes.
  }
}

// Going to Kanban can open the default board straight away instead of the
// list of boards: a choice kept on this device, off until turned on.
const openDefaultKey = "kanban-open-default";

export function readOpenDefault(): boolean {
  try {
    return localStorage.getItem(openDefaultKey) === "on";
  } catch {
    return false;
  }
}

export function saveOpenDefault(on: boolean) {
  try {
    if (on) localStorage.setItem(openDefaultKey, "on");
    else localStorage.removeItem(openDefaultKey);
  } catch {
    // A private window may refuse storage; the choice lasts this visit.
  }
}

// The default board's Calendar view can show the calendar feeds' events
// beside its cards (coreban#59): a choice kept on this device, off until
// turned on. The all-boards Calendar always shows them.
const defaultBoardCalendarsKey = "kanban-default-board-calendars";

export function readDefaultBoardCalendars(): boolean {
  try {
    return localStorage.getItem(defaultBoardCalendarsKey) === "on";
  } catch {
    return false;
  }
}

export function saveDefaultBoardCalendars(on: boolean) {
  try {
    if (on) localStorage.setItem(defaultBoardCalendarsKey, "on");
    else localStorage.removeItem(defaultBoardCalendarsKey);
  } catch {
    // A private window may refuse storage; the choice lasts this visit.
  }
}

// opensDefault is the board going to Kanban opens instead of the list: the
// default board, when that's turned on and the way here didn't ask for the
// list. A link that means the list itself (a breadcrumb, Back to boards)
// carries the navigation state { allBoards: true }.
export function opensDefault(
  on: boolean,
  state: unknown,
  boards: readonly { id: string; default?: boolean }[] | undefined,
): string | null {
  if (!on || (state as { allBoards?: boolean } | null)?.allBoards) return null;
  return (boards && defaultBoardOf(boards)?.id) ?? null;
}

// The List view groups its rows by status (the board's columns, in order)
// or by date (lib/date-groups.ts).
export type ListGroup = "status" | "when";
const listGroupKey = "kanban-list-group";

export function readListGroup(): ListGroup {
  try {
    return localStorage.getItem(listGroupKey) === "when" ? "when" : "status";
  } catch {
    return "status";
  }
}

export function saveListGroup(group: ListGroup) {
  try {
    localStorage.setItem(listGroupKey, group);
  } catch {
    // Private mode: the choice lasts the visit.
  }
}

// Groups folded shut in the List view, kept on this device per board and
// grouping. What's done long ago starts folded.
const foldedKey = (boardId: string) => `kanban-folded:${boardId}`;

export function readFolded(boardId: string): ReadonlySet<string> {
  try {
    const saved = localStorage.getItem(foldedKey(boardId));
    return new Set(saved ? (JSON.parse(saved) as string[]) : ["earlier"]);
  } catch {
    return new Set(["earlier"]);
  }
}

export function saveFolded(boardId: string, folded: ReadonlySet<string>) {
  try {
    localStorage.setItem(foldedKey(boardId), JSON.stringify([...folded]));
  } catch {
    // Private mode: the choice lasts the visit.
  }
}
