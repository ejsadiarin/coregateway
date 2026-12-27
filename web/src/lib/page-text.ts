import { NEW_PAGE_TEXT } from "@/lib/note-page";
import { embedOn } from "@/lib/page-attachments";

// A page is one text, its first line the title: what the Feed, the vault
// and coreban read. Its screen edits the two apart (coregateway#260), so
// content can be written before there is a title. These take the text
// apart and put it back without changing what wasn't edited.

export interface PageText {
  // The lines up to and including the title's, as written.
  head: string;
  // The title as its box shows it; empty while the page has none.
  title: string;
  // Everything under the title line, as written.
  body: string;
}

// A heading's marks before a title, kept when it is edited.
const heading = /^\s*#{1,6}\s+/;

export function splitPage(text: string): PageText {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => l.trim() !== "");
  if (at < 0) return { head: "", title: "", body: "" };
  // A note that starts with a picture or a code block has no title: all of
  // it is content.
  if (embedOn(lines[at]) || /^\s*(```|~~~)/.test(lines[at])) return { head: "", title: "", body: text };
  const line = lines[at].replace(heading, "");
  const bold = /^\*\*((?:(?!\*\*).)+)\*\*\s*$/.exec(line);
  return {
    head: lines.slice(0, at + 1).join("\n"),
    title: line.trim() === NEW_PAGE_TEXT ? "" : bold ? bold[1] : line,
    body: lines.slice(at + 1).join("\n"),
  };
}

const join = (head: string, body: string) => (body ? `${head}\n${body}` : head);

// withTitle is the text under another title. One left empty is kept as
// "Untitled page", so the content under it never becomes the title.
export function withTitle(text: string, title: string): string {
  const { head, body } = splitPage(text);
  if (title.trim() === "") return join(NEW_PAGE_TEXT, body);
  const marks = heading.test(title) ? "" : (heading.exec(head.split("\n").pop()!)?.[0] ?? "");
  return join(marks + title, body);
}

// withBody is the text with other content under the same title.
export function withBody(text: string, body: string): string {
  return join(splitPage(text).head || NEW_PAGE_TEXT, body);
}
