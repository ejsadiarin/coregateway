import { isMedia, type Attachment } from "@/lib/attachments";
import { linkedFiles } from "@/lib/page-attachments";
import type { Note } from "@/types/feed";

// A note made a page (#134) is read on its own screen; the Feed shows it
// as its title with a preview of the rest. These read both from its text.

// The marks a line may open with: a heading, a list item or a checkbox, a
// quote.
const marks = /^(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+|>\s*)/;

const image = /!\[\[[^\]\n]*\]\]|!\[[^\]\n]*\]\([^)\n]*\)/g;
const link = /\[([^\]\n]*)\]\([^)\n]*\)/g;
// A rule, or the line under a table's head.
const rule = /^[\s|:*_-]*$/;

// clean is a line as it reads: no images, links as their words, no marks,
// and nothing for a line that only draws.
const clean = (line: string) => {
  if (rule.test(line)) return "";
  // An escaped mark is text: kept out of the way while the marks go.
  const held: string[] = [];
  return line
    .trimStart()
    .replace(/\\([\\*_`~[\]<>#+=-])/g, (_, c: string) => `\uE000${held.push(c) - 1}\uE001`)
    .replace(image, "")
    .replace(link, "$1")
    .replace(marks, "")
    .replace(/[*~`]+|(?<![\p{L}\p{N}])_+|_+(?![\p{L}\p{N}])/gu, "")
    .replace(/\uE000(\d+)\uE001/g, (_, i: string) => held[Number(i)])
    .trim();
};

// lines are the note's lines that have text, as written.
const lines = (text: string) => text.split("\n").filter((l) => clean(l) !== "");

// NEW_PAGE_TEXT is what a page started from Pages holds until it is
// written in: a page needs text, its first line the title.
export const NEW_PAGE_TEXT = "Untitled page";

// pageTitle is the first line with text, without its markdown marks.
export function pageTitle(text: string): string {
  const first = lines(text)[0];
  return first ? clean(first) : "Untitled page";
}

// pagePreview is the rest of the note after its title, as plain lines:
// blank ones dropped, markdown marks taken off.
export function pagePreview(text: string): string {
  return lines(text).slice(1).map(clean).join("\n");
}

// pageBody is the note's text after its title line, as written: what the
// page shows under its title.
export function pageBody(text: string): string {
  const all = text.split("\n");
  const at = all.findIndex((l) => clean(l) !== "");
  if (at < 0) return "";
  return all
    .slice(at + 1)
    .join("\n")
    .replace(/^\s*\n/, "")
    .trimEnd();
}

// keepLineBreaks makes markdown keep each line on its own line, as the
// Feed shows it, by ending a line followed by another with a hard break.
// Fenced code is left as it is.
export function keepLineBreaks(text: string): string {
  const all = text.split("\n");
  let fenced = false;
  return all
    .map((line, i) => {
      if (/^\s*(```|~~~)/.test(line)) {
        fenced = !fenced;
        return line;
      }
      const next = all[i + 1];
      return !fenced && line.trim() !== "" && next !== undefined && next.trim() !== "" && !/^\s*(```|~~~)/.test(next)
        ? `${line}  `
        : line;
    })
    .join("\n");
}

// shownPages are the live pages among those the Pages list read, newest
// first. A Feed-wide update may leave a note there that is no longer a
// page, or is archived.
export function shownPages(pages: { notes: Note[] }[]): Note[] {
  return pages.flatMap((p) => [...p.notes].reverse()).filter((n) => n.page_made_at && !n.archived_at);
}

// A saved link's line under its title (coreban's savelink): who, where and
// when, then the way to the original.
const savedFrom = /^>\s*(.*?)(?:\s*·\s*)?\[Original\]\([^)\n]*\)\s*$/;
const WORDS_A_MINUTE = 220;

// PageSummary is a page at a glance (coregateway#291): what a card for it
// shows.
export interface PageSummary {
  title: string;
  // Where a saved link came from, such as "Ann (@ann) · X · 10 Mar 2026".
  source: string | null;
  // The first of its text, as plain lines.
  preview: string;
  minutes: number;
  // The first image or video in its text, else its first attached.
  cover: Attachment | null;
  // Its other files, which a cover can't show.
  files: number;
}

export function pageSummary(note: Pick<Note, "text" | "attachments">): PageSummary {
  const media = (note.attachments ?? []).filter(isMedia);
  const byName = new Map(media.map((a) => [a.filename.toLowerCase(), a]));
  const first = linkedFiles(note.text).find((n) => byName.has(n.toLowerCase()));
  const under = note.text.split("\n").filter((l) => l.trim() !== "")[1] ?? "";
  const from = savedFrom.exec(under.trim());
  const body = lines(note.text).slice(1).map(clean).filter((_, i) => !(from && i === 0));
  return {
    title: pageTitle(note.text),
    source: from ? clean(from[1]) || null : null,
    // Enough for a few lines: a page may hold 100,000 characters.
    preview: body.slice(0, 6).join("\n").slice(0, 600),
    minutes: Math.max(1, Math.round(body.join(" ").split(/\s+/).length / WORDS_A_MINUTE)),
    cover: (first && byName.get(first.toLowerCase())) || media[0] || null,
    files: (note.attachments ?? []).length - media.length,
  };
}
