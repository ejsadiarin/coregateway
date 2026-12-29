// Status is where a card stands (coreban ADR-0001): a fixed set shared by
// every board. Each column belongs to exactly one.
export type KanbanStatus = "todo" | "in_progress" | "done";

// KanbanCard mirrors coreban's card responses. status is always the
// column's (ADR-0001), reported for convenience, never set directly.
export interface KanbanCard {
  id: string;
  board_id: string;
  column_id: string;
  status: KanbanStatus;
  title: string;
  description: string;
  // The board's labels applied to this card, by name.
  labels: KanbanLabel[];
  due: KanbanDue | null;
  // Set while the card is archived: hidden from its board, but kept.
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  // Set when the card's column was gone and it landed in the board's first
  // column instead (coreban ADR-0007).
  column_gone?: boolean;
  // On a weekly board (coreban ADR-0008): the week the card is planned
  // into, by its Monday, or null for the Backlog; every week it was planned
  // into, and the weeks it slipped out of unfinished. Absent on a
  // continuous board.
  week?: string | null;
  weeks?: string[];
  slipped?: string[];
  // The card this one is a subtask of, on the same board (coreban#72), or
  // null; parent names it. subtasks are the card's own unarchived ones, in
  // board order, absent when it has none. Subtasks are one level deep.
  parent_id?: string | null;
  parent?: KanbanCardRef;
  subtasks?: KanbanSubtask[];
  // The cards on the board this one waits for, and those that wait for it
  // (coreban#77). Absent from a coreban that doesn't have them yet: the web
  // then leaves dependencies out.
  blocked_by?: KanbanLinkedCard[];
  blocks?: KanbanLinkedCard[];
  // Set when the card was queued under a parent that was gone (or became a
  // subtask) by the time it synced: it was made a plain card instead.
  parent_gone?: boolean;
}

// KanbanCardRef names another card: a subtask's parent.
export interface KanbanCardRef {
  id: string;
  title: string;
  archived?: boolean;
}

// KanbanLinkedCard is the card at the other end of a block. It is in the
// way until it is done or archived.
export interface KanbanLinkedCard {
  id: string;
  title: string;
  status: KanbanStatus;
  archived: boolean;
}

// KanbanSubtask is one of a card's subtasks as its parent shows it.
export interface KanbanSubtask {
  id: string;
  title: string;
  status: KanbanStatus;
  column_id: string;
  // Its own unarchived subtasks (coreban#73).
  subtasks?: KanbanSubtask[];
}

// KanbanLabel is a named tag defined on one board and applied to its cards.
// Names are unique within a board, ignoring case.
export interface KanbanLabel {
  id: string;
  name: string;
  // One of the theme's swatches, or null/absent for automatic (the name
  // hashed onto the chart colours, urgent-like names red).
  color?: KanbanLabelColor | null;
}

export type KanbanLabelColor =
  | "chart-1"
  | "chart-2"
  | "chart-3"
  | "chart-4"
  | "chart-5"
  | "danger"
  | "neutral"
  | "orange"
  | "yellow"
  | "green"
  | "teal"
  | "blue"
  | "purple"
  | "pink";

// KanbanTemplate is a named starting point for a board's new cards
// (coreban#58): a title and description to prefill and labels to apply;
// and (coregateway#230) the column a card starts in, null to leave the
// composer's, and reminders before the date the card is given.
export interface KanbanTemplate {
  id: string;
  name: string;
  title: string;
  description: string;
  labels: KanbanLabel[];
  column_id: string | null;
  reminders: TemplateReminder[];
}

// TemplateReminder is a DueOffset a template can hold: one relative to the
// card's date, as a template has no dates to pick a moment from.
export type TemplateReminder = { minutes: number } | { days: number; time: string } | { start: string };

// KanbanTemplateInput is a template create (name required) or partial edit;
// label_ids replaces the labels, reminders the reminders; column_id null
// clears the column.
export interface KanbanTemplateInput {
  name?: string;
  title?: string;
  description?: string;
  label_ids?: string[];
  column_id?: string | null;
  reminders?: TemplateReminder[];
}

// KanbanLabelEdit is a partial label edit; color null makes it automatic.
export interface KanbanLabelEdit {
  name?: string;
  color?: KanbanLabelColor | null;
}

// KanbanDue is when a card is expected to be finished: a calendar date, or
// an instant (RFC 3339 in the owner's timezone). Requests may send at as a
// wall-clock time with no offset, read in the owner's timezone. start, when
// set, is an earlier day (YYYY-MM-DD) the card runs from to its due
// (coreban#62).
export type KanbanDue = ({ date: string } | { at: string }) & { start?: string };

// KanbanCardEdit is a partial card edit: fields left out stay as they are.
// due: null clears it; archived: false restores the card to the bottom of
// its column.
export interface KanbanCardEdit {
  title?: string;
  description?: string;
  due?: KanbanDue | null;
  archived?: boolean;
  // A weekly board's card: plan it into a week (its Monday, this week or a
  // later one), or null for the Backlog.
  week?: string | null;
  // Make the card a subtask of that card on its board, or (null) a plain
  // card (coreban#72).
  parent_id?: string | null;
}

export interface KanbanColumn {
  id: string;
  name: string;
  status: KanbanStatus;
  position: number;
  // Cards in priority order; present on a single board's columns.
  cards?: KanbanCard[];
}

// KanbanColumnEdit is a partial column edit: fields left out stay as they
// are. Adding a column needs both.
export interface KanbanColumnEdit {
  name?: string;
  status?: KanbanStatus;
}

// KanbanCadence is how a board's work is time-boxed (coreban ADR-0008).
export type KanbanCadence = "continuous" | "weekly";

// KanbanBoard mirrors coreban's board responses. Lists omit columns; a
// single board (GET /api/coreban/boards/:id) carries them in board order.
export interface KanbanBoard {
  id: string;
  name: string;
  // Absent on a board made offline and not yet sent: continuous.
  cadence?: KanbanCadence;
  // The week a weekly board's columns show, by its Monday: only that
  // week's cards are in them.
  week?: string;
  created_at: string;
  updated_at: string;
  columns?: KanbanColumn[];
  // In lists only: the board's unarchived cards by status, a weekly board's in
  // its current week. Absent on a board not yet sent.
  progress?: Record<KanbanStatus, number>;
  // The owner's default board, which the Feed's New card picks first. At
  // most one; absent on a board not yet sent.
  default?: boolean;
}

// KanbanSettings mirrors coreban's settings: the owner's ntfy notification
// target (a topic name under coreban-, or null for none) and how many of
// their devices take Web Push (lib/web-push.ts). saved is false while these
// are coreban's defaults. The timezone isn't here: the gateway owns it
// (useUserTimezone, ADR-0005).
export interface KanbanSettings {
  ntfy_topic: string | null;
  push_devices: number;
  saved: boolean;
}

// AlertLevel is how hard something gets attention. The phone decides what
// each sounds and feels like; emergency is ntfy's "max". silent is kept in
// the message list and never pushed.
export type AlertLevel = "silent" | "normal" | "high" | "emergency";

// AlertSettings mirrors coreban's: the level reminders are sent at, the
// hours ("23:00", in the owner's timezone) in which none goes above normal,
// and the address a tap on an ntfy notification opens, null until saved.
export interface AlertSettings {
  reminders: AlertLevel;
  // The daily quest messages: what they are sent at, and when ("07:00").
  quests: { level: AlertLevel; morning: string; evening: string };
  quiet_hours: { on: boolean; start: string; end: string };
  core_url: string | null;
}

// KanbanReminder mirrors coreban's reminders. Times are RFC 3339 in the
// owner's timezone. next_fire_at is null once nothing is left to send;
// paused says why it won't be sent when it comes.
export interface KanbanReminder {
  id: string;
  message: string;
  schedule: KanbanSchedule;
  next_fire_at: string | null;
  // Why next_fire_at won't be sent when it comes: no notification target,
  // or its card is completed (Done) or archived.
  paused: "no_notification_target" | "card_completed" | "card_archived" | null;
  last_delivery: { at: string; late: boolean; error: string | null } | null;
  // The card the reminder is about, if any.
  card: { id: string; board_id: string; title: string } | null;
  // Set while the reminder is in the Outbox queue (coregateway#98).
  // Set while in the Outbox queue. edit marks a waiting edit of a reminder
  // coreban already has: only a new reminder sends late (coreban ADR-0007).
  queued?: { state: "waiting" | "refused"; reason?: string; edit?: true };
  created_at: string;
  updated_at: string;
}

// KanbanSchedule is when a reminder fires: once at a moment (RFC 3339 in
// the owner's timezone), or a recurring preset at a time of day ("07:00")
// in the owner's timezone.
export type KanbanSchedule =
  | { kind: "once"; at: string }
  | { kind: "daily"; time: string }
  | { kind: "weekly"; time: string; weekdays: KanbanWeekday[] }
  | { kind: "every"; time: string; days: number; from: string };

// KanbanWeekday is an iCalendar day code.
export type KanbanWeekday = "MO" | "TU" | "WE" | "TH" | "FR" | "SA" | "SU";

// KanbanScheduleInput is a schedule as sent: a one-off's at may be a
// wall-clock time with no offset, and an every-N-days from defaults to
// today.
export type KanbanScheduleInput =
  | { kind: "once"; at: string }
  | { kind: "daily"; time: string }
  | { kind: "weekly"; time: string; weekdays: KanbanWeekday[] }
  | { kind: "every"; time: string; days: number; from?: string }
  // Once, at the reminder's card's due (09:00 on a date-only due).
  | { kind: "due" };

// KanbanReminderEdit is a partial edit: fields left out stay as they are.
// card_id attaches it to one of the owner's cards (null detaches); with a
// card, an empty message becomes the card's title.
export interface KanbanReminderEdit {
  message?: string;
  schedule?: KanbanScheduleInput;
  card_id?: string | null;
}
