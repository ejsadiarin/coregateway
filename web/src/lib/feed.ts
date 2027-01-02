import type { InfiniteData } from "@tanstack/react-query";
import { format, isSameDay, isSameYear, subDays } from "date-fns";
import type { BudgetKind, FeedFilter, FeedPage, Note, NoteLink, Quote } from "@/types/feed";
import type { Expense, Income } from "@/types/api";
import { budgetRecordOf, isBudgetLink } from "@/lib/feed-records";
import { describeSchedule, formatWall } from "@/lib/kanban-schedule";
import { columnOption } from "@/lib/kanban-columns";
import { CLOCK, formatPeso, phpAmount } from "@/lib/format";
import { apiBaseUrl } from "@/lib/api";
import type { RecordRef } from "@/lib/feed-search";
import { costPHP, sharesOf, statusOf } from "@/lib/ledger";

const notesUrl = `${apiBaseUrl}/api/coreban/notes`;

// The Feed's query key.
export const feedKey = ["coreban", "feed"];

// The most characters a note's text may hold, and an admin's (coreban's
// caps, coregateway#284).
export const MAX_NOTE_LENGTH = 4000;
export const MAX_ADMIN_NOTE_LENGTH = 12_000;

export const noteLimit = (isAdmin: boolean) => (isAdmin ? MAX_ADMIN_NOTE_LENGTH : MAX_NOTE_LENGTH);

// The most characters a page's text may hold (coreban's cap, coreban#53):
// a page is read on its own, so it may run longer than a note.
export const MAX_PAGE_LENGTH = 100_000;
// longerThan counts as coreban does, by character: an emoji is one, though
// two in a string's length.
export const longerThan = (text: string, max: number) => text.length > max && [...text].length > max;

// Thrown when coreban refuses a note the owner can fix (400, 409); the
// message is coreban's own explanation.
export class NoteRequestError extends Error {
  constructor(detail: string) {
    super(detail);
    this.name = "NoteRequestError";
  }
}

// Thrown when coreban answers 401: the session ended, so signing in again
// is the only way forward.
export class SessionExpiredError extends Error {
  constructor() {
    super("Your session has ended; sign in again");
    this.name = "SessionExpiredError";
  }
}

async function throwIfError(res: Response, op: string): Promise<void> {
  if (res.status === 401) throw new SessionExpiredError();
  if (res.status === 404) throw new Error("Note not found — it may have been deleted on another device");
  if (res.status === 400 || res.status === 409) {
    const body = await res.json().catch(() => null);
    throw new NoteRequestError(typeof body?.error === "string" ? body.error : `Couldn't ${op}`);
  }
  if (!res.ok) throw new Error(`Couldn't ${op} (error ${res.status})`);
}

// fetchFeed loads one page of the Feed: the newest notes, or with before,
// the ones placed earlier than that cursor, narrowed by filter (Pinned is
// coreban's pinned=only). Archived notes come only with withArchived
// (coreban ADR-0006).
export async function fetchFeed(before?: string, filter: FeedFilter = "all", withArchived = false): Promise<FeedPage> {
  const q = new URLSearchParams();
  if (before) q.set("before", before);
  if (filter === "pinned") q.set("pinned", "only");
  else if (filter !== "all") q.set("only", filter);
  if (withArchived) q.set("archived", "include");
  const url = q.size ? `${notesUrl}?${q}` : notesUrl;
  const res = await fetch(url, { credentials: "include" });
  await throwIfError(res, "load the Feed");
  return res.json();
}

// searchFeed loads one page of the notes matching q, as fetchFeed pages all
// of them. records are the live expenses and incomes the web found matching
// itself (matchRecords).
export async function searchFeed(
  q: string,
  records: RecordRef[],
  before?: string,
  filter: FeedFilter = "all",
  withArchived = false,
): Promise<FeedPage> {
  const res = await fetch(`${notesUrl}/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({
      q,
      records,
      before,
      only: filter === "all" || filter === "pinned" ? undefined : filter,
      pinned: filter === "pinned" ? "only" : undefined,
      archived: withArchived ? "include" : undefined,
    }),
  });
  await throwIfError(res, "search the Feed");
  return res.json();
}

// fetchNoteDays lists the dates from `from` to `to` (YYYY-MM-DD, inclusive)
// on which the owner has a note that isn't archived, counted in their
// timezone (coreban GET /notes/days).
export async function fetchNoteDays(from: string, to: string): Promise<string[]> {
  const res = await fetch(`${notesUrl}/days?${new URLSearchParams({ from, to })}`, { credentials: "include" });
  await throwIfError(res, "load the days with notes");
  return ((await res.json()) as { days: string[] }).days;
}

async function send(method: string, url: string, body: unknown, op: string): Promise<Note> {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify(body),
  });
  await throwIfError(res, op);
  return res.json();
}

// postNote posts text, or uploads (by id) with the text as their caption;
// replyTo makes it a reply to that note.
export const postNote = ({ text, attachments, replyTo }: { text: string; attachments?: string[]; replyTo?: string }) =>
  send(
    "POST",
    notesUrl,
    { text, ...(attachments?.length && { attachments }), ...(replyTo && { reply_to: replyTo }) },
    "post this note",
  );

// editNoteText changes a note's text, edited from base: an edit made over a
// newer text is merged with it, or kept as a conflict copy (coreban#61).
export const editNoteText = (id: string, text: string, base: string) =>
  send("PATCH", `${notesUrl}/${id}`, { text, base }, "edit this note");

// editNoteFront changes a note's properties, and nothing else of it; a new
// date in them moves the note there (coreban#78).
export const editNoteFront = (id: string, front: string) =>
  send("PATCH", `${notesUrl}/${id}`, { front }, "edit this page's properties");

// setNoteArchived archives or restores a note. Archiving an expense or
// income note sends the content it last showed as its snapshot: the record
// was deleted in corefinance just before.
export const setNoteArchived = (id: string, archived: boolean, snapshot?: Expense | Income) =>
  send(
    "PATCH",
    `${notesUrl}/${id}`,
    snapshot ? { archived, snapshot } : { archived },
    archived ? "archive this note" : "restore this note",
  );

// setNotePinned pins or unpins a note; it keeps its place in the Feed.
export const setNotePinned = (id: string, pinned: boolean) =>
  send("PATCH", `${notesUrl}/${id}`, { pinned }, pinned ? "pin this note" : "unpin this note");

// setNotePage makes a note a page, read on its own screen, or a plain
// note again (#134).
// text, when given, is set in the same edit.
export const setNotePage = (id: string, page: boolean, text?: string) =>
  send(
    "PATCH",
    `${notesUrl}/${id}`,
    { page, ...(text !== undefined && { text }) },
    page ? "make this note a page" : "make this page a plain note",
  );

// noteKey is one note's query, under the Feed's so a Feed refresh reads it
// again; it holds a Note, not a Feed page, so Feed-wide updates pass it by.
export const noteKey = (id: string) => [...feedKey, "note", id];

// pagesKey is the Pages list's query: a Feed view, so Feed-wide updates
// reach it.
export const pagesKey = [...feedKey, "pages"];

// PAGES_SIZE is how many pages the Pages list reads at a time.
export const PAGES_SIZE = 30;

// fetchPages loads one page of the owner's pages (#135), newest first like
// the Feed, older than before when given. Archived ones are left out.
export async function fetchPages(before?: string): Promise<FeedPage> {
  const q = new URLSearchParams({ page: "only", limit: String(PAGES_SIZE) });
  if (before) q.set("before", before);
  const res = await fetch(`${notesUrl}?${q}`, { credentials: "include" });
  await throwIfError(res, "load your pages");
  return res.json();
}

// fetchNote reads one note as the Feed shows it, archived or not.
export async function fetchNote(id: string): Promise<Note> {
  const res = await fetch(`${notesUrl}/${id}`, { credentials: "include" });
  await throwIfError(res, "load this note");
  return res.json();
}

// postBudgetNote adds a note to the end of the Feed for an expense or
// income just created in corefinance.
export const postBudgetNote = (kind: BudgetKind, recordId: string) =>
  send("POST", notesUrl, { link: { kind, id: recordId } }, `add this ${kind}'s note`);

// saveSnapshot keeps what the Feed last showed of a record it found gone.
// coreban keeps only the first one any device sends.
export const saveSnapshot = (id: string, snapshot: Expense | Income) =>
  send("PATCH", `${notesUrl}/${id}`, { snapshot }, "save this note's last content");

export async function deleteNote(id: string): Promise<void> {
  const res = await fetch(`${notesUrl}/${id}`, { method: "DELETE", credentials: "include" });
  await throwIfError(res, "delete this note");
}

// The Feed as React Query holds it: pages[0] is the newest page, and each
// later page goes further back in time.
export type FeedData = InfiniteData<FeedPage, unknown>;

// feedNotes reads the loaded pages back as one Feed, oldest first. A note
// that a refetch moved across a page boundary shows once.
export function feedNotes(data: FeedData | undefined): Note[] {
  if (!data) return [];
  const seen = new Set<string>();
  const out: Note[] = [];
  for (let i = data.pages.length - 1; i >= 0; i--) {
    for (const n of data.pages[i].notes) {
      if (seen.has(n.id)) continue;
      seen.add(n.id);
      out.push(n);
    }
  }
  return out;
}

// isFeedData tells the Feed's own cached pages from the other reads kept
// under feedKey (its budget records, the days with notes).
export const isFeedData = (data: unknown): data is FeedData =>
  typeof data === "object" && data !== null && Array.isArray((data as FeedData).pages);

function mapPages(data: FeedData | undefined, f: (page: FeedPage, i: number) => FeedPage): FeedData | undefined {
  return data && { ...data, pages: data.pages.map(f) };
}

// appendNote puts a just-posted note at the end of the Feed.
export const appendNote = (data: FeedData | undefined, note: Note) =>
  mapPages(data, (p, i) => (i === 0 ? { ...p, notes: [...p.notes, note] } : p));

// withPinnedNote puts a just-pinned note into a cached Pinned view, in its
// place by when it was posted: on the newest page that reaches back to it.
// One older than every loaded page is left for that page to bring, and an
// unpinned note, or one already there, changes nothing.
export function withPinnedNote(data: FeedData | undefined, note: Note): FeedData | undefined {
  if (!data || !note.pinned_at || data.pages.some((p) => p.notes.some((n) => n.id === note.id))) return data;
  const at = Date.parse(note.posted_at);
  const i = data.pages.findIndex(
    (p) => p.notes.length === 0 || at >= Date.parse(p.notes[0].posted_at) || !p.older,
  );
  if (i < 0) return data;
  return mapPages(data, (p, j) =>
    j === i ? { ...p, notes: [...p.notes, note].sort((x, y) => Date.parse(x.posted_at) - Date.parse(y.posted_at)) } : p,
  );
}

// requote gives every reply to id the quote q: a quote shows the note as
// it is now.
const requote = (n: Note, id: string, q: Quote): Note => (n.reply_to?.note?.id === id ? { ...n, reply_to: q } : n);

// replaceNote swaps in a note's new state (edited, archived, restored),
// in its place and in every quote of it.
export const replaceNote = (data: FeedData | undefined, note: Note) => {
  const q: Quote = { deleted: false, note: { ...note, reply_to: null } };
  return mapPages(data, (p) => ({
    ...p,
    notes: p.notes.map((n) => requote(n.id === note.id ? note : n, note.id, q)),
  }));
};

// removeNote drops a permanently deleted note; its replies quote nothing.
export const removeNote = (data: FeedData | undefined, id: string) =>
  mapPages(data, (p) => ({
    ...p,
    notes: p.notes.filter((n) => n.id !== id).map((n) => requote(n, id, { deleted: true, note: null })),
  }));

// removeRecordNotes drops the notes of a deleted expense or income, and
// marks their quotes gone (coregateway#96).
export const removeRecordNotes = (data: FeedData | undefined, recordId: string): FeedData | undefined => {
  if (!data) return data;
  const gone = (l: NoteLink | null | undefined) =>
    !!l && (l.kind === "expense" || l.kind === "income") && l.record_id === recordId;
  return mapPages(data, (p) => ({
    ...p,
    notes: p.notes
      .filter((n) => !gone(n.link))
      .map((n) => (n.reply_to && gone(n.reply_to.note?.link) ? { ...n, reply_to: { deleted: true, note: null } } : n)),
  }));
};

// noteTime says when a note was posted, in the device's timezone: just
// the time today, "Yesterday" before it, the day before that, and the
// year once it differs.
export function noteTime(iso: string, now: Date = new Date()): string {
  const at = new Date(iso);
  if (isSameDay(at, now)) return format(at, CLOCK);
  if (isSameDay(at, subDays(now, 1))) return `Yesterday, ${format(at, CLOCK)}`;
  return format(at, isSameYear(at, now) ? `EEE d MMM, ${CLOCK}` : `EEE d MMM yyyy, ${CLOCK}`);
}

// FeedDay is one day of the Feed: its notes in order, under a heading.
export interface FeedDay {
  key: string; // yyyy-MM-dd, local
  label: string;
  notes: Note[];
}

// dayLabel names a Feed day: Today, Yesterday, or the weekday and date,
// with the year once it differs.
export function dayLabel(at: Date, now: Date = new Date()): string {
  if (isSameDay(at, now)) return "Today";
  if (isSameDay(at, subDays(now, 1))) return "Yesterday";
  return format(at, isSameYear(at, now) ? "EEE, MMM d" : "EEE, MMM d, yyyy");
}

// feedDays groups notes (oldest first) by the local day they sit on.
// dayKey is the day a note sits under in the Feed, on the device's clock.
export const dayKey = (iso: string) => format(new Date(iso), "yyyy-MM-dd");

export function feedDays(notes: Note[], now: Date = new Date()): FeedDay[] {
  const days: FeedDay[] = [];
  for (const n of notes) {
    const at = new Date(n.posted_at);
    const key = dayKey(n.posted_at);
    const last = days[days.length - 1];
    if (last?.key === key) last.notes.push(n);
    else days.push({ key, label: dayLabel(at, now), notes: [n] });
  }
  return days;
}

// recordStatus is a budget record's status for its date (statusOf).
export const recordStatus = (r: Expense | Income) => statusOf(r.status, ("expense_date" in r ? r.expense_date : r.date).slice(0, 10));

// dayNet is a day's income less its spending, over the live, posted budget
// records its notes show: an expense at the owner's cost, so paidBack, the
// incomes that paid a share of one (paidShareIncomes), are left out.
export function dayNet(notes: Note[], paidBack: Set<string> = new Set()): { net: number; any: boolean } {
  let net = 0;
  let any = false;
  for (const n of notes) {
    const l = n.link;
    if (!isBudgetLink(l) || l.deleted) continue;
    const r = budgetRecordOf(l);
    if (!r || paidBack.has(r.id) || recordStatus(r) !== "posted") continue;
    any = true;
    net += "expense_date" in r ? -costPHP(r, sharesOf(r)) : phpAmount(r);
  }
  return { net, any };
}

// A piece of a note's text: plain, or a link to open (href set).
export interface TextPiece {
  text: string;
  href?: string;
}

// http(s) links and bare www addresses, not inside a longer word.
const linkPattern = /(?<![\w@./-])(?:https?:\/\/|www\.)[^\s<>"]+/gi;

// trimLink drops what ends a sentence or closes a bracket around a link
// rather than belonging to it, keeping a closing bracket the link opened
// itself (a Wikipedia "Go_(programming_language)").
function trimLink(url: string): string {
  for (;;) {
    const last = url.at(-1);
    if (last && ".,!?;:'".includes(last)) {
      url = url.slice(0, -1);
    } else if (last === ")" && url.split("(").length < url.split(")").length) {
      url = url.slice(0, -1);
    } else {
      return url;
    }
  }
}

// splitLinks cuts a note's text into plain pieces and links, so links can
// be tapped. Only http(s) links are made: nothing is fetched to preview
// them, and no other scheme (javascript:) can become a link.
export function splitLinks(text: string): TextPiece[] {
  const pieces: TextPiece[] = [];
  let at = 0;
  for (const m of text.matchAll(linkPattern)) {
    const url = trimLink(m[0]);
    const start = m.index;
    if (start > at) pieces.push({ text: text.slice(at, start) });
    pieces.push({ text: url, href: url.toLowerCase().startsWith("www.") ? `https://${url}` : url });
    at = start + url.length;
  }
  if (at < text.length) pieces.push({ text: text.slice(at) });
  return pieces.reduce<TextPiece[]>((out, p) => {
    const prev = out.at(-1);
    if (prev && !prev.href && !p.href) prev.text += p.text;
    else out.push({ ...p });
    return out;
  }, []);
}

// copyText puts text on the clipboard. The Clipboard API needs a secure
// context, which a phone on the tailnet over plain http is not, so it
// falls back to the older copy command there.
export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  const ok = document.execCommand("copy");
  area.remove();
  if (!ok) throw new Error("Couldn't copy this note");
}

// budgetDay shows the calendar day corefinance stores ("2026-11-12" or
// a midnight timestamp) without shifting it into another timezone.
function budgetDay(date: string, currentYear: number): string {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  const day = new Date(y, m - 1, d);
  if (Number.isNaN(day.getTime())) return "";
  return format(day, y === currentYear ? "EEE d MMM" : "EEE d MMM yyyy");
}

// linkKindName names each kind of linked record as the owner reads it.
export const linkKindName: Record<NoteLink["kind"], string> = {
  reminder: "Reminder",
  card: "Card",
  expense: "Expense",
  income: "Income",
};

// linkSummary is the one line a linked note shows about its record: what
// it is, and when (a reminder's next send, a budget record's day) or where
// (a card's board, column, and status; a budget record's category). Times
// are the owner's wall clock, as coreban renders them; a budget record's
// day is the calendar day corefinance stores.
export function linkSummary(
  link: NoteLink,
  currentYear: number,
  categoryName: (id: string) => string | undefined = () => undefined,
): { title: string; detail: string } {
  let title: string;
  let detail = "";
  if (isBudgetLink(link)) {
    const r = budgetRecordOf(link);
    title = linkKindName[link.kind];
    if (r) {
      title = [formatPeso(r.amount, r.currency), r.description].filter(Boolean).join(" · ");
      const day = "expense_date" in r ? r.expense_date : r.date;
      detail = [
        r.category_id && categoryName(r.category_id),
        day && budgetDay(day, currentYear),
      ]
        .filter(Boolean)
        .join(" · ");
    }
  } else if (link.kind === "reminder") {
    const r = link.reminder;
    title = r?.message ?? "Reminder";
    if (r) {
      const at = r.next_fire_at ?? (r.schedule.kind === "once" ? r.schedule.at : null);
      detail = at ? formatWall(at, currentYear) : describeSchedule(r.schedule);
    }
  } else {
    const c = link.card;
    title = c?.title ?? "Card";
    if (c) {
      const where = columnOption({ name: c.column_name, status: c.status });
      detail = `${c.board_name} · ${where}${c.archived_at ? " · archived" : ""}`;
    }
  }
  return { title: link.deleted ? `${title} (deleted)` : title, detail };
}

// archivePrompt is the confirmation archiving a note needs, naming what
// happens to its record, or null when only the note changes (a plain note,
// a record already gone, a card already archived).
export function archivePrompt(note: Note): string | null {
  const link = note.link;
  if (!link || link.deleted) return null;
  if (link.kind === "reminder" && link.reminder) {
    return `Archive this note and delete its reminder \u201c${link.reminder.message}\u201d? The reminder can't be brought back.`;
  }
  if (link.kind === "card" && link.card && !link.card.archived_at) {
    return `Archive this note and archive its card \u201c${link.card.title}\u201d? Restore the note to bring the card back.`;
  }
  return null;
}

// deleteRecordPrompt is the confirmation deleting a live expense or income
// from the Feed needs (coreban ADR-0006): the record leaves corefinance and
// its note stays as a "(deleted)" line. null for any other note.
export function deleteRecordPrompt(note: Note): string | null {
  const link = note.link;
  if (!isBudgetLink(link) || link.deleted) return null;
  const r = budgetRecordOf(link);
  const what = r
    ? `the ${link.kind} \u201c${r.description || linkKindName[link.kind]}\u201d (${formatPeso(r.amount, r.currency)})`
    : `this ${link.kind}`;
  return `Delete ${what}? It leaves the budget for good; its note stays in the Feed marked deleted.`;
}

// canErase says whether permanently deleting a note removes it for good. A
// live expense or income's note can't go while its record lives: the sync
// gives every budget record a note (coreban ADR-0005), so it would be back
// the next time the Feed opens. Delete the record instead.
export const canErase = (note: Note): boolean => !isBudgetLink(note.link) || note.link.deleted;

// notePreview is the one line a collapsed note shows: its text, a linked
// note's record, or what its attachments are when it has no caption.
export function notePreview(
  note: Note,
  currentYear: number,
  categoryName?: (id: string) => string | undefined,
): string {
  if (note.link) return linkSummary(note.link, currentYear, categoryName).title;
  if (note.text || !note.attachments?.length) return note.text;
  const count = (kind: string) => note.attachments!.filter((a) => a.kind === kind).length;
  return [
    [count("image"), "image"],
    [count("video"), "video"],
    [count("file"), "file"],
  ]
    .filter(([n]) => n)
    .map(([n, what]) => `${n} ${what}${n === 1 ? "" : "s"}`)
    .join(", ");
}

// quoteLine is the one line a reply's quote shows of the note it answers.
export function quoteLine(
  quote: Quote,
  currentYear: number,
  categoryName?: (id: string) => string | undefined,
): string {
  return quote.note ? notePreview(quote.note, currentYear, categoryName) : "Note deleted";
}

// noteCopyText is what Copy puts on the clipboard: a plain note's text
// (never its attachments), or
// a linked note's one-line summary.
export function noteCopyText(
  note: Note,
  currentYear: number,
  categoryName?: (id: string) => string | undefined,
): string {
  if (!note.link) return note.text;
  const { title, detail } = linkSummary(note.link, currentYear, categoryName);
  return detail ? `${title} · ${detail}` : title;
}

// enterSends says whether a key press in a note's text box sends it. On a
// desktop Enter sends, leaving Shift+Enter to type a line break. A touch
// device's keyboard has no Shift+Enter, so there Enter is a line break and
// the Send or Save button sends. Ctrl+Enter or Cmd+Enter sends anywhere, for
// a hardware keyboard on a tablet. The Enter that confirms an IME word
// never sends (Safari flags it only by keyCode 229).
export function enterSends(
  e: { key: string; shiftKey: boolean; ctrlKey: boolean; metaKey: boolean; isComposing: boolean; keyCode: number },
  touchDevice: boolean,
): boolean {
  if (e.key !== "Enter" || e.isComposing || e.keyCode === 229) return false;
  return e.ctrlKey || e.metaKey || (!touchDevice && !e.shiftKey);
}
