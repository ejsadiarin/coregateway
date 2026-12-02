import { apiBaseUrl } from "@/lib/api";
import { KanbanBoardNotFoundError, KanbanRequestError } from "@/lib/kanban";
import type { KanbanBoard, KanbanCard, KanbanScheduleInput } from "@/types/kanban";

// A weekly board's weeks (coreban ADR-0008): each week's goal and retro
// note, its Week review, and This week across every weekly board.

// KanbanWeek is one week of a board, by its Monday: its optional goal and
// retro note.
export interface KanbanWeek {
  week: string;
  goal: string | null;
  retro: string | null;
}

// KanbanWeekEdit is a partial week edit: a field left out stays, null (or
// blank) clears it.
export interface KanbanWeekEdit {
  goal?: string | null;
  retro?: string | null;
}

// KanbanReview is a Week review: the week's goal and retro note, and its
// cards each in one group. remaining is the cards a week not yet ended
// still holds unfinished.
export interface KanbanReview extends KanbanWeek {
  completed: KanbanCard[];
  slipped: KanbanCard[];
  archived: KanbanCard[];
  remaining: KanbanCard[];
}

// KanbanThisWeek is the current week of every weekly board, each under its
// own columns with that week's goal.
export interface KanbanThisWeek {
  week: string;
  boards: (KanbanBoard & { goal: string | null })[];
}

// thisWeekKey is the This week page's query key; every kanban write sent
// refreshes it.
export const thisWeekKey = ["kanban", "this-week"] as const;

// A week goal and retro note's longest, in characters, as coreban caps them.
export const MAX_GOAL = 500;
export const MAX_RETRO = 20000;

const weekUrl = (boardId: string, week: string) =>
  `${apiBaseUrl}/api/coreban/boards/${boardId}/weeks/${encodeURIComponent(week)}`;

export const weekPath = (boardId: string, week: string) => `/api/coreban/boards/${boardId}/weeks/${week}`;

// answer reads coreban's answer, throwing what the owner should be told
// for a missing board or a refused request.
async function answer<T>(res: Response, op: string): Promise<T> {
  if (res.status === 404) throw new KanbanBoardNotFoundError();
  if (res.status === 400 || res.status === 409) {
    const body = await res.json().catch(() => null);
    throw new KanbanRequestError(op, res.status, typeof body?.error === "string" ? body.error : "");
  }
  if (!res.ok) throw new Error(`Error ${op}: ${res.status}`);
  return res.json();
}

const read = async <T,>(url: string, op: string): Promise<T> =>
  answer<T>(await fetch(url, { credentials: "include" }), op);

export const fetchKanbanWeek = (boardId: string, week: string) =>
  read<KanbanWeek>(weekUrl(boardId, week), "fetching the week");

export const fetchKanbanReview = (boardId: string, week: string) =>
  read<KanbanReview>(`${weekUrl(boardId, week)}/review`, "fetching the week review");

export const fetchKanbanThisWeek = () =>
  read<KanbanThisWeek>(`${apiBaseUrl}/api/coreban/boards/this-week`, "fetching this week");

// editKanbanWeek sets or clears a week's goal or retro note.
export async function editKanbanWeek(boardId: string, week: string, edit: KanbanWeekEdit): Promise<KanbanWeek> {
  const res = await fetch(weekUrl(boardId, week), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(edit),
  });
  return answer<KanbanWeek>(res, "saving the week");
}

// A weekly board's nudges are ordinary recurring reminders (coreban
// ADR-0008): plan the week on Monday morning, review it on Sunday evening.
export type WeekReminder = {
  message: string;
  schedule: Extract<KanbanScheduleInput, { kind: "weekly" }>;
};

export function weekReminders(boardName: string): WeekReminder[] {
  return [
    { message: `Plan your week: ${boardName}`, schedule: { kind: "weekly", time: "09:00", weekdays: ["MO"] } },
    { message: `Review your week: ${boardName}`, schedule: { kind: "weekly", time: "18:00", weekdays: ["SU"] } },
  ];
}

// missingWeekReminders is the board's week reminders the owner doesn't
// already have, by message, so switching back and forth adds none twice.
export function missingWeekReminders(boardName: string, existing: { message: string }[]): WeekReminder[] {
  const have = new Set(existing.map((r) => r.message.trim()));
  return weekReminders(boardName).filter((r) => !have.has(r.message));
}
