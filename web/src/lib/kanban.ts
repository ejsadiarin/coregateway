import type {
  AlertLevel,
  AlertSettings,
  KanbanBoard,
  KanbanCadence,
  KanbanCard,
  KanbanCardEdit,
  KanbanColumn,
  KanbanColumnEdit,
  KanbanLabel,
  KanbanLabelEdit,
  KanbanReminder,
  KanbanReminderEdit,
  KanbanSettings,
  KanbanTemplate,
  KanbanTemplateInput,
} from "@/types/kanban";
import { apiBaseUrl } from "@/lib/api";

const boardsUrl = `${apiBaseUrl}/api/coreban/boards`;

// Thrown when a board is missing. coreban answers 404 for both "never
// existed" and "belongs to someone else", and the message must not
// distinguish them either.
export class KanbanBoardNotFoundError extends Error {
  constructor() {
    super("Board not found — it may have been deleted on another device");
    this.name = "KanbanBoardNotFoundError";
  }
}

// Thrown when a card is missing from its board (or the board is gone).
export class KanbanCardNotFoundError extends Error {
  constructor() {
    super("Card not found — it may have been changed on another device");
    this.name = "KanbanCardNotFoundError";
  }
}

// Thrown when coreban refuses a request the owner can fix (400, 409).
// detail is coreban's own explanation, e.g. "ntfy_topic must start with
// coreban-", for showing beside the field it names.
export class KanbanRequestError extends Error {
  constructor(
    op: string,
    readonly status: number,
    readonly detail: string,
  ) {
    super(detail ? `Error ${op}: ${detail}` : `Error ${op}: ${status}`);
    this.name = "KanbanRequestError";
  }
}

// kanbanErrorText is what to show for a failed kanban request: coreban's own
// explanation when it gave one.
export const kanbanErrorText = (err: unknown, fallback: string) =>
  err instanceof KanbanRequestError && err.detail ? err.detail : err instanceof Error ? err.message : fallback;

async function throwIfError(
  res: Response,
  op: string,
  notFound: () => Error = () => new KanbanBoardNotFoundError(),
): Promise<void> {
  if (res.status === 404) throw notFound();
  if (res.status === 400 || res.status === 409) {
    const body = await res.json().catch(() => null);
    throw new KanbanRequestError(op, res.status, typeof body?.error === "string" ? body.error : "");
  }
  if (!res.ok) throw new Error(`Error ${op}: ${res.status}`);
}

const cardNotFound = () => new KanbanCardNotFoundError();

const columnNotFound = () => new Error("Column not found — it may have been changed on another device");

const reminderNotFound = () => new Error("Reminder not found — it may have been deleted on another device");

export async function fetchKanbanBoards(): Promise<KanbanBoard[]> {
  const res = await fetch(boardsUrl, { credentials: "include" });
  await throwIfError(res, "fetching boards");
  return res.json();
}

export async function createKanbanBoard(name: string): Promise<KanbanBoard> {
  const res = await fetch(boardsUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ name }),
  });
  await throwIfError(res, "creating board");
  return res.json();
}

export async function renameKanbanBoard(id: string, name: string): Promise<KanbanBoard> {
  const res = await fetch(`${boardsUrl}/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ name }),
  });
  await throwIfError(res, "renaming board");
  return res.json();
}

export async function deleteKanbanBoard(id: string): Promise<void> {
  const res = await fetch(`${boardsUrl}/${id}`, {
    method: "DELETE",
    credentials: "include",
  });
  await throwIfError(res, "deleting board");
}

// setKanbanBoardCadence runs a board continuously or week by week.
export async function setKanbanBoardCadence(id: string, cadence: KanbanCadence): Promise<KanbanBoard> {
  const res = await fetch(`${boardsUrl}/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ cadence }),
  });
  await throwIfError(res, "changing the board's cadence");
  return res.json();
}

// setKanbanBoardDefault makes a board the owner's default (on), taking it
// off any other, or clears it.
export async function setKanbanBoardDefault(id: string, on: boolean): Promise<KanbanBoard> {
  const res = await fetch(`${boardsUrl}/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ default: on }),
  });
  await throwIfError(res, on ? "making the board the default" : "clearing the default board");
  return res.json();
}

// fetchKanbanBoard returns one board with its columns in order, each
// carrying its cards in priority order. A weekly board shows the week
// given by its Monday, the current week when none is.
export async function fetchKanbanBoard(id: string, week?: string): Promise<KanbanBoard> {
  const query = week ? `?week=${encodeURIComponent(week)}` : "";
  const res = await fetch(`${boardsUrl}/${id}${query}`, { credentials: "include" });
  await throwIfError(res, "fetching board");
  return res.json();
}

const cardsUrl = (boardId: string) => `${boardsUrl}/${boardId}/cards`;

// FeedNote gives a record created from the Feed its note there: "new"
// adds one at the end, a plain note's id converts that note in place.
export type FeedNote = "new" | string;

// createKanbanCard makes a card. On a weekly board, week plans it (null:
// the Backlog); left out, it goes into the current week.
export async function createKanbanCard(
  boardId: string,
  columnId: string,
  title: string,
  note?: FeedNote,
  week?: string | null,
  parentId?: string,
): Promise<KanbanCard> {
  const res = await fetch(cardsUrl(boardId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({
      column_id: columnId,
      title,
      note,
      ...(week !== undefined && { week }),
      ...(parentId && { parent_id: parentId }),
    }),
  });
  await throwIfError(res, "creating card");
  return res.json();
}

export async function editKanbanCard(
  boardId: string,
  cardId: string,
  edit: KanbanCardEdit,
): Promise<KanbanCard> {
  const res = await fetch(`${cardsUrl(boardId)}/${cardId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(edit),
  });
  await throwIfError(res, "saving card", cardNotFound);
  return res.json();
}

// transferKanbanCard moves a card, with its subtasks, to another of the
// owner's boards (coreban#74), and returns it as it is there.
export async function transferKanbanCard(boardId: string, cardId: string, target: string): Promise<KanbanCard> {
  const res = await fetch(`${cardsUrl(boardId)}/${cardId}/transfer`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ board_id: target }),
  });
  await throwIfError(res, "moving card", cardNotFound);
  return res.json();
}

// fetchKanbanCards lists a board's unarchived cards in priority order: on
// a weekly board, those of every week and its Backlog.
export async function fetchKanbanCards(boardId: string): Promise<KanbanCard[]> {
  const res = await fetch(cardsUrl(boardId), { credentials: "include" });
  await throwIfError(res, "fetching cards");
  return res.json();
}

// fetchKanbanArchivedCards lists a board's archived cards, most recently
// archived first.
export async function fetchKanbanArchivedCards(boardId: string): Promise<KanbanCard[]> {
  const res = await fetch(`${cardsUrl(boardId)}?archived=true`, { credentials: "include" });
  await throwIfError(res, "fetching archived cards");
  return res.json();
}

// fetchKanbanBacklog lists a weekly board's Backlog: its cards planned into
// no week, in priority order.
export async function fetchKanbanBacklog(boardId: string): Promise<KanbanCard[]> {
  const res = await fetch(`${cardsUrl(boardId)}?backlog=true`, { credentials: "include" });
  await throwIfError(res, "fetching the backlog");
  return res.json();
}

// deleteKanbanCard removes a card for good, archived or not.
export async function deleteKanbanCard(boardId: string, cardId: string): Promise<void> {
  const res = await fetch(`${cardsUrl(boardId)}/${cardId}`, { method: "DELETE", credentials: "include" });
  await throwIfError(res, "deleting card", cardNotFound);
}

// moveKanbanCard puts a card into a column at index, its slot among that
// column's other cards (top is 0). The card's status follows the column.
export async function moveKanbanCard(
  boardId: string,
  cardId: string,
  columnId: string,
  index: number,
): Promise<KanbanCard> {
  const res = await fetch(`${cardsUrl(boardId)}/${cardId}/move`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ column_id: columnId, index }),
  });
  await throwIfError(res, "moving card", cardNotFound);
  return res.json();
}

const columnsUrl = (boardId: string) => `${boardsUrl}/${boardId}/columns`;

// addKanbanColumn appends a column with a status to the board.
export async function addKanbanColumn(boardId: string, column: Required<KanbanColumnEdit>): Promise<KanbanColumn> {
  const res = await fetch(columnsUrl(boardId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(column),
  });
  await throwIfError(res, "adding column");
  return res.json();
}

// editKanbanColumn renames a column or changes its status. coreban refuses
// (409) to leave a status with no column on the board.
export async function editKanbanColumn(boardId: string, columnId: string, edit: KanbanColumnEdit): Promise<KanbanColumn> {
  const res = await fetch(`${columnsUrl(boardId)}/${columnId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(edit),
  });
  await throwIfError(res, "saving column", columnNotFound);
  return res.json();
}

// moveKanbanColumn puts a column at index among the board's other columns
// (leftmost is 0).
export async function moveKanbanColumn(boardId: string, columnId: string, index: number): Promise<KanbanColumn> {
  const res = await fetch(`${columnsUrl(boardId)}/${columnId}/move`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ index }),
  });
  await throwIfError(res, "moving column", columnNotFound);
  return res.json();
}

// deleteKanbanColumn removes an empty column. coreban refuses (409) one
// holding cards or the board's last column of its status.
export async function deleteKanbanColumn(boardId: string, columnId: string): Promise<void> {
  const res = await fetch(`${columnsUrl(boardId)}/${columnId}`, { method: "DELETE", credentials: "include" });
  await throwIfError(res, "deleting column", columnNotFound);
}

const templatesUrl = (boardId: string) => `${boardsUrl}/${boardId}/templates`;

const templateNotFound = () => new Error("Template not found — it may have been deleted on another device");

// fetchKanbanTemplates lists the board's card templates by name.
export async function fetchKanbanTemplates(boardId: string): Promise<KanbanTemplate[]> {
  const res = await fetch(templatesUrl(boardId), { credentials: "include" });
  await throwIfError(res, "fetching templates");
  return res.json();
}

export async function createKanbanTemplate(boardId: string, input: KanbanTemplateInput): Promise<KanbanTemplate> {
  const res = await fetch(templatesUrl(boardId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(input),
  });
  await throwIfError(res, "creating template");
  return res.json();
}

export async function editKanbanTemplate(
  boardId: string,
  templateId: string,
  input: KanbanTemplateInput,
): Promise<KanbanTemplate> {
  const res = await fetch(`${templatesUrl(boardId)}/${templateId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(input),
  });
  await throwIfError(res, "editing template", templateNotFound);
  return res.json();
}

export async function deleteKanbanTemplate(boardId: string, templateId: string): Promise<void> {
  const res = await fetch(`${templatesUrl(boardId)}/${templateId}`, { method: "DELETE", credentials: "include" });
  await throwIfError(res, "deleting template", templateNotFound);
}

const labelsUrl = (boardId: string) => `${boardsUrl}/${boardId}/labels`;

const labelNotFound = () => new Error("Label not found — it may have been deleted on another device");

// fetchKanbanLabels lists the board's labels by name.
export async function fetchKanbanLabels(boardId: string): Promise<KanbanLabel[]> {
  const res = await fetch(labelsUrl(boardId), { credentials: "include" });
  await throwIfError(res, "fetching labels");
  return res.json();
}

// createKanbanLabel defines a label on the board. coreban refuses (409) a
// name the board already has, ignoring case.
export async function createKanbanLabel(boardId: string, name: string): Promise<KanbanLabel> {
  const res = await fetch(labelsUrl(boardId), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ name }),
  });
  await throwIfError(res, "creating label");
  return res.json();
}

// editKanbanLabel renames or recolours a label; a null color makes it
// automatic again.
export async function editKanbanLabel(boardId: string, labelId: string, edit: KanbanLabelEdit): Promise<KanbanLabel> {
  const res = await fetch(`${labelsUrl(boardId)}/${labelId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(edit),
  });
  await throwIfError(res, "editing label", labelNotFound);
  return res.json();
}

// deleteKanbanLabel deletes a label, taking it off every card.
export async function deleteKanbanLabel(boardId: string, labelId: string): Promise<void> {
  const res = await fetch(`${labelsUrl(boardId)}/${labelId}`, { method: "DELETE", credentials: "include" });
  await throwIfError(res, "deleting label", labelNotFound);
}

// setKanbanCardLabel applies (on) or removes one of the board's labels on a
// card.
export async function setKanbanCardLabel(boardId: string, cardId: string, labelId: string, on: boolean): Promise<void> {
  const res = await fetch(`${cardsUrl(boardId)}/${cardId}/labels/${labelId}`, {
    method: on ? "PUT" : "DELETE",
    credentials: "include",
  });
  await throwIfError(res, on ? "applying label" : "removing label", labelNotFound);
}

// setKanbanCardBlocker makes the card wait for another card on its board
// (on), or no longer (coreban#77).
export async function setKanbanCardBlocker(boardId: string, cardId: string, blockerId: string, on: boolean): Promise<void> {
  const res = await fetch(`${cardsUrl(boardId)}/${cardId}/blockers/${blockerId}`, {
    method: on ? "PUT" : "DELETE",
    credentials: "include",
  });
  await throwIfError(res, on ? "linking the cards" : "unlinking the cards");
}

const settingsUrl = `${apiBaseUrl}/api/coreban/settings`;

// fetchKanbanSettings reads the owner's coreban settings.
export async function fetchKanbanSettings(): Promise<KanbanSettings> {
  const res = await fetch(settingsUrl, { credentials: "include" });
  await throwIfError(res, "fetching settings");
  return res.json();
}

export async function saveKanbanSettings(settings: Pick<KanbanSettings, "ntfy_topic">): Promise<KanbanSettings> {
  const res = await fetch(settingsUrl, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(settings),
  });
  await throwIfError(res, "saving settings");
  return res.json();
}

const alertsUrl = `${apiBaseUrl}/api/coreban/alerts`;

// fetchAlertSettings reads how hard the owner's reminders get attention.
export async function fetchAlertSettings(): Promise<AlertSettings> {
  const res = await fetch(alertsUrl, { credentials: "include" });
  await throwIfError(res, "fetching alert settings");
  return withAlertDefaults(await res.json());
}

// withAlertDefaults fills what a copy of the settings lacks with coreban's
// defaults: one kept on a device from an older Core has no quests
// (coregateway#235), and Settings read it before its fresh load came.
export function withAlertDefaults(got: Partial<AlertSettings> | null | undefined): AlertSettings {
  const g = got && typeof got === "object" ? got : {};
  return {
    reminders: g.reminders ?? "emergency",
    quests: { level: "emergency", morning: "07:00", evening: "20:00", ...g.quests },
    quiet_hours: { on: false, start: "23:00", end: "07:00", ...g.quiet_hours },
    core_url: g.core_url ?? null,
  };
}

// saveAlertSettings replaces them. A null core_url keeps the stored one.
export async function saveAlertSettings(settings: AlertSettings): Promise<AlertSettings> {
  const res = await fetch(alertsUrl, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(settings),
  });
  await throwIfError(res, "saving alert settings");
  return res.json();
}

// sendTestAlert sends the owner one notification now, at the given level.
export async function sendTestAlert(level: AlertLevel): Promise<void> {
  const res = await fetch(`${apiBaseUrl}/api/coreban/reminders/test`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ level }),
  });
  await throwIfError(res, "sending a test alert");
}

const remindersUrl = `${apiBaseUrl}/api/coreban/reminders`;

// remindersKey is the query key of the owner's reminders list, shared by
// every page that shows or changes them.
export const remindersKey = ["kanban", "reminders"] as const;

// fetchKanbanReminders lists the owner's reminders (only one card's, given
// cardId), soonest first.
export async function fetchKanbanReminders(cardId?: string): Promise<KanbanReminder[]> {
  const url = cardId ? `${remindersUrl}?card_id=${encodeURIComponent(cardId)}` : remindersUrl;
  const res = await fetch(url, { credentials: "include" });
  await throwIfError(res, "fetching reminders");
  return res.json();
}

export async function createKanbanReminder(
  input: Required<Pick<KanbanReminderEdit, "message" | "schedule">> &
    Pick<KanbanReminderEdit, "card_id"> & { note?: FeedNote },
): Promise<KanbanReminder> {
  const res = await fetch(remindersUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(input),
  });
  await throwIfError(res, "creating reminder");
  return res.json();
}

export async function editKanbanReminder(id: string, edit: KanbanReminderEdit): Promise<KanbanReminder> {
  const res = await fetch(`${remindersUrl}/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(edit),
  });
  await throwIfError(res, "saving reminder", reminderNotFound);
  return res.json();
}

export async function deleteKanbanReminder(id: string): Promise<void> {
  const res = await fetch(`${remindersUrl}/${id}`, { method: "DELETE", credentials: "include" });
  await throwIfError(res, "deleting reminder", reminderNotFound);
}
