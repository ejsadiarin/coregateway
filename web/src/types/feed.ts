import type { KanbanDue, KanbanLabel, KanbanReminder, KanbanStatus } from "@/types/kanban";
import type { Expense, Income } from "@/types/api";
import type { Attachment } from "@/lib/attachments";

// Note mirrors coreban's note responses: an item in the owner's Feed,
// either free text the owner posted or a window onto one linked record.
export interface Note {
  id: string;
  // A plain note's text; empty on a linked note.
  text: string;
  // The record a linked note shows; null on a plain note.
  link: NoteLink | null;
  // A plain note's images and videos, in album order; its text is their
  // caption, and may be empty.
  attachments?: Attachment[];
  // Set while the note is archived: collapsed in the Feed, kept, and still
  // in its place.
  archived_at: string | null;
  // When the note was pinned (coreban#50), null or absent when it isn't. A
  // pinned note keeps its place in the Feed.
  pinned_at?: string | null;
  // When the note was made a page (#134, coreban#51), null or absent when
  // it isn't. A page is read on its own screen and keeps its place in the
  // Feed.
  page_made_at?: string | null;
  // The note's properties (coreban#78): its front matter's text, without
  // the --- lines, kept beside the text and never in it. Absent from an
  // older coreban and on a note still in the queue.
  front?: string;
  // Where the note sits in the Feed: when it was posted, or for a budget
  // record's note the record's date (coreban ADR-0005).
  posted_at: string;
  // "feed" for a note posted from the Feed, "budget" for one the sync made.
  origin: "feed" | "budget";
  // The note a reply answers (coreban CONTEXT "Reply"); null on a note
  // that isn't a reply, and on the note inside a quote.
  reply_to?: Quote | null;
  created_at: string;
  updated_at: string;
}

// Quote is the note a reply answers, as it is now: still quoted once
// archived (its archived_at set), and gone (deleted, no note) once
// permanently deleted.
export interface Quote {
  deleted: boolean;
  note: Note | null;
}

// FeedFilter narrows the Feed: every note, only plain/reminder/card
// notes, only expense and income notes, or only pinned notes.
export type FeedFilter = "all" | "notes" | "budget" | "pinned";

// FeedPage is one page of the Feed, oldest first. older is the cursor for
// the page before it, null once the page reaches the first note.
export interface FeedPage {
  notes: Note[];
  older: string | null;
}

// NoteLink is the one record a note shows: live while it exists, and its
// last state once deleted (deleted: true). reminder or card is set for its
// kind, unless a deleted record left nothing behind.
//
// An expense or income lives in corefinance: coreban sends only its
// record_id, plus (once deleted) the snapshot the web saved. The Feed fills
// expense or income in from corefinance (showBudget).
export type NoteLink =
  | { kind: "reminder"; deleted: boolean; reminder?: KanbanReminder }
  | { kind: "card"; deleted: boolean; card?: NoteCard }
  | { kind: "expense"; deleted: boolean; record_id: string; expense?: Expense }
  | { kind: "income"; deleted: boolean; record_id: string; income?: Income };

// BudgetKind names the linked records that live in corefinance.
export type BudgetKind = "expense" | "income";

// A budget record and its kind, as the Feed last showed it.
export type ShownRecord = { kind: "expense"; record: Expense } | { kind: "income"; record: Income };

// NoteCard is a linked card as its note shows it.
export interface NoteCard {
  id: string;
  board_id: string;
  board_name: string;
  column_name: string;
  status: KanbanStatus;
  title: string;
  archived_at: string | null;
  // The live card's labels, due (an instant in UTC, or a day) and
  // description; absent for a deleted card.
  labels?: KanbanLabel[];
  due?: KanbanDue;
  description?: string;
}
