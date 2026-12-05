import type { Note } from "@/types/feed";

// A note made a page (#134) is read on its own screen; the Feed shows it
// as its title with a preview of the rest. These read both from its text.

// The marks a line may open or wrap with: a heading, a list item or a
// checkbox, bold or italics, a quote.
const marks = /^(?:#{1,6}\s+|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+|>\s*)|[*_~`]+/g;

const clean = (line: string) =>
  line
    .trimStart()
    .replace(marks, "")
    .replace(/[*_~`]+/g, "")
    .trim();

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

// feedExcerpt is as much of a page as the Feed shows: all of it up to
// max characters (a note's limit), else its start, cut at the last line or
// word break before max, ending in "…". A code fence left open is closed
// so the "…" reads as text after it.
export function feedExcerpt(text: string, max: number): { text: string; cut: boolean } {
  const chars = [...text];
  if (chars.length <= max) return { text, cut: false };
  let head = chars.slice(0, max).join("");
  const floor = Math.floor(head.length * 0.8);
  const line = head.lastIndexOf("\n");
  const word = head.search(/\s\S*$/);
  if (line > floor) head = head.slice(0, line);
  else if (word > floor) head = head.slice(0, word);
  head = head.trimEnd();
  const fences = head.split("\n").filter((l) => /^\s*(```|~~~)/.test(l)).length;
  return { text: fences % 2 ? `${head}\n\`\`\`\n\n…` : `${head}…`, cut: true };
}
