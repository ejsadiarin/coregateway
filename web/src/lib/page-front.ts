import { frontInner, frontOf, withDate, withFrontInner, withTags } from "@/lib/journal";
import { wallNowIn } from "@/lib/kanban-schedule";
import { zonedMoment } from "@/lib/outbox-records";
import type { Note } from "@/types/feed";

// A page's properties (coregateway#299, coreban#78): front matter like a
// journal entry's, kept beside the page's text and never in it, so the
// journal's own helpers edit it as a file with no text under it.

type Fronted = Pick<Note, "front" | "posted_at">;

const asFile = (front: string) => (front ? `---\n${front}\n---\n` : "");

// The keys the vault writes in a page's file: never part of the owner's.
const VAULT_KEY = /^(core_id|created):/;

// clean is front as coreban keeps it, so what was sent and what it answers
// compare as the same.
const clean = (front: string) =>
  front
    .replace(/\r/g, "")
    .split("\n")
    .filter((l) => !VAULT_KEY.test(l))
    .join("\n")
    .trimEnd();

// pageDate is a page's date as a wall-clock time (YYYY-MM-DDTHH:mm) in
// zone: its properties', or when it was posted while they have none.
export const pageDate = (note: Fronted, zone: string) =>
  frontOf(asFile(note.front ?? "")).date || wallNowIn(new Date(note.posted_at), zone);

export const pageTags = (note: Pick<Note, "front">) => (note.front ? frontOf(asFile(note.front)).tags : []);

// frontAsText is the properties to edit as text; a page with none starts
// from its date and no tags.
export const frontAsText = (note: Fronted, zone: string) =>
  note.front || frontInner(withTags(withDate("", pageDate(note, zone)), []));

export const frontWithDate = (front: string, wall: string) => clean(frontInner(withDate(asFile(front), wall)));
export const frontWithTags = (front: string, tags: string[]) => clean(frontInner(withTags(asFile(front), tags)));
export const frontFromText = (inner: string) => clean(frontInner(withFrontInner("", inner)));

// frontProblem is why coreban would refuse front, or "".
export function frontProblem(front: string): string {
  if (front.split("\n").some((l) => /^(---|\.\.\.)[ \t]*$/.test(l))) return "Properties can't hold a line of --- or ...";
  if ([...front].length > 10_000) return "Properties hold at most 10,000 characters.";
  return "";
}

// postedWith is when the note is posted once it has front: a new date
// moves it, never past now, as coreban does.
export function postedWith(note: Fronted, front: string, zone: string, now: Date): string {
  const { date } = frontOf(asFile(front));
  if (!date || date === pageDate(note, zone)) return note.posted_at;
  const at = zonedMoment(date.slice(0, 10), date.slice(11), zone);
  return Date.parse(at) > now.getTime() ? now.toISOString() : at;
}
