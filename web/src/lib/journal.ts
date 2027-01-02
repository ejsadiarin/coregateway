import { MAX_ADMIN_BYTES } from "@/lib/attachments";
import { apiBaseUrl } from "@/lib/api";
import { wallNowIn } from "@/lib/kanban-schedule";
import { newId } from "@/lib/new-id";
import { outboxKey, type OutboxItem } from "@/lib/outbox";

// The journal (coregateway#177): one admin's Obsidian journal, read and
// written by coreban straight in its folder on the homelab, never copied.
// Each entry is a Markdown file named `YYYYMMDD Title.md` with Templater's
// front matter (date, tags); its images sit in the vault's assets folder,
// named after it. Writes go through the Outbox queue like a page's, and
// what was read stays on the device as last-seen data.

const base = `${apiBaseUrl}/api/coreban/journal`;
export const JOURNAL_PATH = "/api/coreban/journal";

export interface JournalStatus {
  // Whether you hold the journal.
  on: boolean;
  // Whether another account does: one at a time.
  held_elsewhere: boolean;
  // Whether coreban can see the journal's folder.
  available: boolean;
  entries: number;
}

export interface JournalEntry {
  // The file's name without .md: the entry's identity.
  name: string;
  title: string;
  // YYYY-MM-DDTHH:mm, the front matter's date (or the name's day), or "".
  date: string;
  tags: string[];
  preview: string;
  modified: string;
  size: number;
}

export interface JournalFull extends JournalEntry {
  // The whole file, front matter included.
  text: string;
  version: string;
}

export interface JournalWritten {
  entry: JournalFull;
  created: boolean;
  merged: boolean;
  conflict_copy?: string;
  // The name the edit was sent to, when that entry had been renamed in
  // the folder and the edit went to it as entry.name.
  moved_from?: string;
}

export const journalKeys = {
  all: ["journal"] as const,
  status: ["journal", "status"] as const,
  // q "" is the whole list; a search is its own read, never kept.
  entries: (q = "") => ["journal", "entries", q] as const,
  entry: (name: string) => ["journal", "entry", name] as const,
  // An edit of name that clashed with one made in the folder, kept as a
  // conflict copy (its name).
  conflict: (name: string) => ["journal", "conflict", name] as const,
  // An entry renamed in the folder while an edit of it waited: its new
  // name, which the entry's screen follows.
  moved: (name: string) => ["journal", "moved", name] as const,
};

async function json<T>(res: Response, op: string): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(typeof body?.error === "string" ? body.error : `Error ${op}: ${res.status}`);
  }
  return res.json();
}

export const entryPath = (name: string) => `${JOURNAL_PATH}/entries/${encodeURIComponent(name)}`;
export const assetUrl = (file: string) => `${base}/assets/${encodeURIComponent(file)}`;

export async function fetchJournalStatus(): Promise<JournalStatus> {
  return json(await fetch(base, { credentials: "include", cache: "no-store" }), "reading the journal");
}

export async function setJournal(on: boolean): Promise<JournalStatus> {
  const res = await fetch(base, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ on }),
  });
  return json(res, "changing the journal");
}

export async function fetchJournalEntries(q = ""): Promise<JournalEntry[]> {
  const url = `${base}/entries${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`;
  const body = await json<{ entries: JournalEntry[] }>(await fetch(url, { credentials: "include" }), "reading the journal");
  return body.entries;
}

export async function fetchJournalEntry(name: string): Promise<JournalFull> {
  return json(await fetch(`${apiBaseUrl}${entryPath(name)}`, { credentials: "include" }), "reading the entry");
}

// writeJournalEntry writes straight to coreban, for an account without
// the queue.
export async function writeJournalEntry(name: string, text: string, base: string | null): Promise<JournalWritten> {
  const res = await fetch(`${apiBaseUrl}${entryPath(name)}`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, base }),
  });
  return json(res, "saving the entry");
}

export async function renameJournalEntry(from: string, to: string): Promise<JournalFull> {
  const res = await fetch(`${apiBaseUrl}${entryPath(from)}/name`, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ to }),
  });
  return json(res, "renaming the entry");
}

// uploadJournalAsset saves a file into the assets folder for entry, named
// as Obsidian's rename plugin would, and answers that name.
export async function uploadJournalAsset(entry: string, file: File): Promise<string> {
  if (file.size > MAX_ADMIN_BYTES) throw new Error(`${file.name || "This file"} is too large: an attachment may be at most 100 MB.`);
  const ext = extOf(file.name) || extOfType(file.type);
  const res = await fetch(`${base}/assets?entry=${encodeURIComponent(entry)}&ext=${encodeURIComponent(ext)}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": file.type || "application/octet-stream" },
    body: file,
  });
  return (await json<{ name: string }>(res, "attaching the file")).name;
}

const extOf = (n: string) => (/\.[a-z0-9]{1,5}$/i.exec(n)?.[0] ?? "").toLowerCase();
const TYPE_EXT: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "image/avif": ".avif",
  "image/heic": ".heic",
  "video/mp4": ".mp4",
  "video/quicktime": ".mov",
  "video/webm": ".webm",
  "video/x-m4v": ".m4v",
  "video/x-matroska": ".mkv",
  "video/3gpp": ".3gp",
  "video/ogg": ".ogv",
  "application/pdf": ".pdf",
};
const extOfType = (t: string) => TYPE_EXT[t] ?? "";

const IMAGE = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".avif", ".heic", ".svg", ".bmp"]);
const VIDEO = new Set([".mp4", ".mov", ".webm", ".m4v", ".mkv", ".3gp", ".ogv"]);

// mediaKind is how a linked file shows in the editor, by its extension.
export function mediaKind(file: string): "image" | "video" | null {
  const e = extOf(file);
  return IMAGE.has(e) ? "image" : VIDEO.has(e) ? "video" : null;
}

// Names: the same rules coreban holds them to, its 200 being bytes.
const BAD_NAME = /[/\\:*?"<>|#^[\]\p{Cc}]/u;
export function validName(n: string): boolean {
  return n.length > 0 && new TextEncoder().encode(n).length <= 200 && !n.startsWith(".") && n === n.trim() && !n.endsWith(".") && !BAD_NAME.test(n);
}
export const NAME_RULE = "A title can't hold / \\ : * ? \" < > | # ^ [ ] or end in a dot.";

const DAY = /^(\d{8}) (.+)$/;

// titleOf is a name without its leading day; dayOf that day, if any.
export const titleOf = (name: string) => DAY.exec(name)?.[2] ?? name;
export const dayOf = (name: string) => DAY.exec(name)?.[1] ?? "";

// newEntry is a new entry as the Templater template makes it: named
// `YYYYMMDD Title`, dated `YYYY-MM-DDTH:mm`, in the owner's zone.
export function newEntry(title: string, now: Date, zone: string): { name: string; text: string } {
  const wall = wallNowIn(now, zone); // YYYY-MM-DDTHH:MM
  const [day, time] = wall.split("T");
  const [hh, mm] = time.split(":");
  return {
    name: `${day.replace(/-/g, "")} ${title.trim()}`,
    text: `---\ndate: ${day}T${Number(hh)}:${mm}\ntags: []\n---\n\n`,
  };
}

// splitFront parts a file into its front matter block, as written (with
// its --- lines and the line break after them), and the text after it:
// head + body is the file again.
export function splitFront(text: string): { head: string; body: string } {
  const m = /^\uFEFF?---\r?\n(?:.*\r?\n)*?---(?:\r?\n|$)/.exec(text);
  return m ? { head: m[0], body: text.slice(m[0].length) } : { head: "", body: text };
}

// frontOf reads date and tags from an entry's text, as coreban does.
export function frontOf(text: string): { date: string; tags: string[] } {
  const { head } = splitFront(text);
  const lines = head.replace(/\r/g, "").split("\n").slice(1);
  if (lines.at(-1) === "") lines.pop();
  lines.pop(); // the closing ---
  let date = "";
  const tags: string[] = [];
  const clean = (t: string) => t.trim().replace(/^["']|["']$/g, "").replace(/^#/, "");
  for (let i = 0; i < lines.length; i++) {
    const m = /^([A-Za-z_][\w-]*):(.*)$/.exec(lines[i]);
    if (!m) continue;
    const val = m[2].trim();
    if ((m[1] === "date" || m[1] === "created") && !date) {
      const d = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?/.exec(val.replace(/^["']/, ""));
      if (d) date = `${d[1]}-${d[2]}-${d[3]}T${(d[4] ?? "0").padStart(2, "0")}:${d[5] ?? "00"}`;
    } else if (m[1] === "tags") {
      if (val) {
        for (const t of val.replace(/^\[|\]$/g, "").split(",")) if (clean(t)) tags.push(clean(t));
      } else {
        while (i + 1 < lines.length && /^\s*- /.test(lines[i + 1])) {
          const t = clean(lines[++i].replace(/^\s*- /, ""));
          if (t) tags.push(t);
        }
      }
    }
  }
  return { date, tags };
}

// The front matter's lines, as written: lines holds each line between the
// --- lines (a CRLF file keeps its \r), eol the file's line break.
function frontLines(text: string): { lines: string[]; eol: string; body: string; had: boolean } {
  const { head, body } = splitFront(text);
  const eol = /\r\n/.test(head || text) ? "\r\n" : "\n";
  if (!head) return { lines: [], eol, body, had: false };
  const lines = head.replace(/\r/g, "").split("\n").slice(1);
  if (lines.at(-1) === "") lines.pop();
  lines.pop(); // the closing ---
  return { lines, eol, body, had: true };
}

function withFront(lines: string[], eol: string, body: string, had: boolean): string {
  const head = ["---", ...lines, "---"].join(eol) + eol;
  // A front matter made here is followed by a blank line, as Templater's.
  return had || body.startsWith(eol) || body === "" ? head + body : head + eol + body;
}

const keyAt = (lines: string[], key: string) => lines.findIndex((l) => new RegExp(`^${key}:`).test(l));
// valueEnd is the line after key i's value: its list items, if any.
function valueEnd(lines: string[], i: number): number {
  let j = i + 1;
  while (j < lines.length && /^\s+\S|^- /.test(lines[j])) j++;
  return j;
}

// frontInner is the front matter's text between its --- lines.
export function frontInner(text: string): string {
  return frontLines(text).lines.join("\n");
}

// withFrontInner is text with its front matter's text replaced by inner.
export function withFrontInner(text: string, inner: string): string {
  const { eol, body, had } = frontLines(text);
  const lines = inner.replace(/\r/g, "").replace(/\n+$/, "").split("\n");
  if (!inner.trim()) return had ? body.replace(new RegExp(`^${eol}`), "") : text;
  return withFront(lines, eol, body, had);
}

// dateLike writes wall (YYYY-MM-DDTHH:mm) in the shape of the date it
// replaces, so a file keeps its own way of writing dates: an hour padded
// or not, seconds, a zone, quotes. A new date is written as Templater's
// template writes it (YYYY-MM-DDTH:mm).
export function dateLike(old: string | null, wall: string): string {
  const [day, time] = wall.split("T");
  const [hh, mm] = time.split(":");
  if (old === null) return `${day}T${Number(hh)}:${mm}`;
  const q = /^["']/.exec(old)?.[0] ?? "";
  const bare = q ? old.slice(1, -1) : old;
  if (/^\d{4}-\d{2}-\d{2}$/.test(bare) && time === "00:00") return q + day + q;
  const m = /T(\d{1,2}):\d{2}(:\d{2})?(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/.exec(bare);
  const hour = m && m[1].length === 1 ? String(Number(hh)) : hh;
  const secs = m?.[2] ? ":00" : "";
  const frac = m?.[3] ? "." + "0".repeat(m[3].length - 1) : "";
  return `${q}${day}T${hour}:${mm}${secs}${frac}${m?.[4] ?? ""}${q}`;
}

// withDate is text with its front matter's date set to wall, in the
// shape the old date had; a date is added at the end if there was none.
export function withDate(text: string, wall: string): string {
  const { lines, eol, body, had } = frontLines(text);
  const i = keyAt(lines, "date");
  if (i >= 0) lines[i] = `date: ${dateLike(lines[i].slice(5).trim() || null, wall)}`;
  else lines.push(`date: ${dateLike(null, wall)}`);
  return withFront(lines, eol, body, had);
}

// withTags is text with its front matter's tags set, as a list in the
// indent the file's lists use (Templater's two spaces if it has none),
// or `tags: []`. Tags are added after the date if there were none.
export function withTags(text: string, tags: string[]): string {
  const { lines, eol, body, had } = frontLines(text);
  const indent = /^(\s*)- /.exec(lines.find((l) => /^\s*- /.test(l)) ?? "")?.[1] ?? "  ";
  const value = tags.length ? ["tags:", ...tags.map((t) => `${indent}- ${t}`)] : ["tags: []"];
  const i = keyAt(lines, "tags");
  if (i >= 0) lines.splice(i, valueEnd(lines, i) - i, ...value);
  else {
    const d = keyAt(lines, "date");
    lines.splice(d >= 0 ? valueEnd(lines, d) : lines.length, 0, ...value);
  }
  return withFront(lines, eol, body, had);
}

// A tag as Obsidian takes one: letters, numbers, _ - and /, not only digits.
export const validTag = (t: string) => /^[\p{L}\p{N}_\-/]+$/u.test(t) && !/^\d+$/.test(t);
export const TAG_RULE = "A tag can hold letters, numbers, _ - and /, and not only numbers.";

// withId is text with an id that named the entry as from (as older
// entries' front matter does) changed to to; any other id stays.
export function withId(text: string, from: string, to: string): string {
  const { lines, eol, body, had } = frontLines(text);
  const i = keyAt(lines, "id");
  if (i < 0) return text;
  const v = lines[i].slice(3).trim();
  const q = /^["']/.exec(v)?.[0] ?? "";
  if ((q ? v.slice(1, -1) : v) !== from) return text;
  lines[i] = `id: ${q}${to}${q}`;
  return withFront(lines, eol, body, had);
}

// withDay is name with its leading day moved to the day of date, when it
// had date's old day; any other name stays as it is.
export function withDay(name: string, oldDate: string, date: string): string {
  const day = dayOf(name);
  const compact = (d: string) => d.slice(0, 10).replace(/-/g, "");
  if (!day || !oldDate || day !== compact(oldDate)) return name;
  return compact(date) + name.slice(8);
}

// previewOf is the start of an entry's text, without lines that only embed.
export function previewOf(text: string): string {
  const lines = splitFront(text)
    .body.split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !/^!\[.*(\]\]|\))$/.test(l));
  return lines.join("\n").slice(0, 300);
}

// describe is an entry as the list shows it, from its text.
export function describe(name: string, text: string, modified: string): JournalEntry {
  const { date, tags } = frontOf(text);
  const day = dayOf(name);
  return {
    name,
    title: titleOf(name),
    date: date || (day ? `${day.slice(0, 4)}-${day.slice(4, 6)}-${day.slice(6)}T00:00` : ""),
    tags,
    preview: previewOf(text),
    modified,
    size: text.length,
  };
}

// whenOf is an entry's date as a Date in local time, or null.
export function whenOf(e: Pick<JournalEntry, "date">): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(e.date);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null;
}

const sortKey = (e: JournalEntry) => e.date || e.modified.slice(0, 16);

// newestFirst orders entries as coreban does.
export const newestFirst = (a: JournalEntry, b: JournalEntry) => {
  const ka = sortKey(a);
  const kb = sortKey(b);
  return ka !== kb ? (ka < kb ? 1 : -1) : a.name < b.name ? 1 : a.name > b.name ? -1 : 0;
};

// The queue's journal writes. Every one waits for the journal writes made
// before it, so an entry is made before it is edited, and renamed before
// an edit under its new name goes.

export interface JournalShows {
  name: string;
  // A rename's old name.
  from?: string;
}

export const isJournalItem = (i: OutboxItem) =>
  i.kind === "journal-write" || i.kind === "journal-rename" || i.kind === "journal-delete";

function item(
  account: string,
  op: string,
  kind: OutboxItem["kind"],
  path: string,
  body: unknown,
  shows: JournalShows,
  queue: OutboxItem[],
  now: Date,
  seq: number,
  method: OutboxItem["method"] = "PUT",
): OutboxItem {
  const id = `journal:${op}:${seq}:${newId()}`;
  return {
    key: outboxKey(account, id),
    id,
    account,
    kind,
    method,
    path,
    body,
    shows,
    after: queue.filter(isJournalItem).map((i) => i.id),
    made_at: now.toISOString(),
    seq,
    state: "waiting",
    attempts: 0,
  };
}

// journalWriteItem puts text in entry name, from base (null: a new entry).
export function journalWriteItem(o: {
  account: string;
  name: string;
  text: string;
  base: string | null;
  queue: OutboxItem[];
  now: Date;
  seq: number;
}): OutboxItem {
  return item(o.account, "write", "journal-write", entryPath(o.name), { text: o.text, base: o.base }, { name: o.name }, o.queue, o.now, o.seq);
}

export function journalRenameItem(o: {
  account: string;
  from: string;
  to: string;
  queue: OutboxItem[];
  now: Date;
  seq: number;
}): OutboxItem {
  return item(o.account, "rename", "journal-rename", `${entryPath(o.from)}/name`, { to: o.to }, { name: o.to, from: o.from }, o.queue, o.now, o.seq);
}

// journalDeleteItem deletes entry name: coreban moves its file to the
// journal folder's .trash.
export function journalDeleteItem(o: { account: string; name: string; queue: OutboxItem[]; now: Date; seq: number }): OutboxItem {
  return item(o.account, "delete", "journal-delete", entryPath(o.name), {}, { name: o.name }, o.queue, o.now, o.seq, "DELETE");
}

// deleteJournalEntry deletes straight on coreban, for an account without
// the queue.
export async function deleteJournalEntry(name: string): Promise<void> {
  const res = await fetch(`${apiBaseUrl}${entryPath(name)}`, { method: "DELETE", credentials: "include" });
  if (!res.ok) await json(res, "deleting the entry");
}

// Queued is what the journal's waiting writes make of it: each entry's
// latest text, entries renamed (new name to old) and entries made.
export interface Queued {
  texts: Map<string, { text: string; at: string }>;
  renamedFrom: Map<string, string>;
  made: Set<string>;
  deleted: Set<string>;
}

export function queuedJournal(items: OutboxItem[]): Queued {
  const q: Queued = { texts: new Map(), renamedFrom: new Map(), made: new Set(), deleted: new Set() };
  for (const i of items) {
    if (i.state !== "waiting" || !isJournalItem(i)) continue;
    const shows = i.shows as JournalShows;
    if (i.kind === "journal-write") {
      const body = i.body as { text: string; base: string | null };
      q.texts.set(shows.name, { text: body.text, at: i.made_at });
      if (body.base === null) {
        q.made.add(shows.name);
        q.deleted.delete(shows.name);
      }
    } else if (i.kind === "journal-delete") {
      q.texts.delete(shows.name);
      q.made.delete(shows.name);
      q.deleted.add(shows.name);
    } else if (shows.from) {
      const t = q.texts.get(shows.from);
      if (t) q.texts.set(shows.name, t);
      q.texts.delete(shows.from);
      if (q.made.delete(shows.from)) q.made.add(shows.name);
      q.renamedFrom.set(shows.name, q.renamedFrom.get(shows.from) ?? shows.from);
      q.renamedFrom.delete(shows.from);
    }
  }
  return q;
}

// withQueuedEntries is the list with the queue's waiting writes on it.
export function withQueuedEntries(entries: JournalEntry[], items: OutboxItem[]): JournalEntry[] {
  const q = queuedJournal(items);
  if (q.texts.size === 0 && q.renamedFrom.size === 0 && q.deleted.size === 0) return entries;
  const oldToNew = new Map([...q.renamedFrom].map(([n, o]) => [o, n]));
  const out = entries.map((e) => {
    const name = oldToNew.get(e.name) ?? e.name;
    const t = q.texts.get(name);
    if (t) return describe(name, t.text, t.at);
    return name === e.name ? e : { ...e, name, title: titleOf(name) };
  });
  const have = new Set(out.map((e) => e.name));
  for (const name of q.made) {
    const t = q.texts.get(name);
    if (t && !have.has(name)) out.push(describe(name, t.text, t.at));
  }
  return out.filter((e) => !q.deleted.has(e.name)).sort(newestFirst);
}
