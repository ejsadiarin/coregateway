import { format } from "date-fns";
import type { AttachmentKind } from "@/lib/attachments";

// A page's attachments, Obsidian-style (coregateway#166): a file pasted or
// dropped into a page is named for the vault's attachments folder and
// linked on its own line as attachments/<name>, which the vault worker
// writes to ~/vault/core/attachments and leaves in place (coreban#64).

export const ATTACHMENTS_DIR = "attachments";

// The extension an image or video is saved with, by its content type:
// coreban refuses a name that doesn't end in it.
const mediaExtensions: Record<string, string> = {
  "image/webp": "webp",
  "image/gif": "gif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};

// The longest a page's title runs in a name, before the date and time.
const MAX_TITLE = 100;

// fileTitle is a page's title made safe as a file name everywhere the
// vault goes: no path or wiki-link characters, no control characters.
export function fileTitle(title: string): string {
  const safe = Array.from(
    title
      .replace(/[\\/:*?"<>|#^[\]]/g, " ")
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^\.+|\.+$/g, ""),
  )
    .slice(0, MAX_TITLE)
    .join("")
    .trim();
  return safe || "Untitled";
}

// attachmentName is what a file is called in the vault: an image or video
// after its page and the time it was added (Trip plan 20261210-101500.webp),
// a document by its own name. coreban numbers a clash (free-name).
export function attachmentName(
  f: { kind: AttachmentKind; contentType: string; name: string },
  title: string,
  now: Date,
): string {
  if (f.kind === "file") return f.name;
  const ext = mediaExtensions[f.contentType] ?? "bin";
  return `${fileTitle(title)} ${format(now, "yyyyMMdd-HHmmss")}.${ext}`;
}

// linkTarget is the attachments/<name> a page links, escaped so spaces and
// brackets survive in a Markdown link.
export function linkTarget(name: string): string {
  return `${ATTACHMENTS_DIR}/${encodeURIComponent(name).replace(/\(/g, "%28").replace(/\)/g, "%29")}`;
}

// embedText is the line a page holds for an attachment: an embed for an
// image or video, a link for a document.
export function embedText(kind: AttachmentKind, name: string): string {
  if (kind === "file") return `[${name.replace(/[[\]]/g, "")}](${linkTarget(name)})`;
  return `![](${linkTarget(name)})`;
}

// What a target names: the file's name, its folder and anchors taken off,
// or null for a web address, an email or a heading in the same page.
function nameOf(target: string): string | null {
  let t = target.trim().replace(/^<(.*)>$/, "$1");
  if (!t || t.includes(":") || t.startsWith("#")) return null;
  t = t.split("#")[0].split("?")[0];
  try {
    t = decodeURIComponent(t);
  } catch {
    // Left as written.
  }
  const name = t.split("/").pop() ?? "";
  return name || null;
}

const markdownLink = /!?\[[^\]\n]*\]\(\s*(<[^>\n]+>|[^)\s]+)(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)/g;
const wikiLink = /!?\[\[([^\]|#^\n]+)(?:[#^|][^\]\n]*)?\]\]/g;

// linkedFiles is every file name a text links or embeds, as written: a
// journal entry's images are found by these in the vault's assets folder.
export function linkedFiles(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(markdownLink)) {
    const n = nameOf(m[1]);
    if (n) out.push(n);
  }
  for (const m of text.matchAll(wikiLink)) {
    const n = nameOf(m[1]);
    if (n) out.push(n);
  }
  return out;
}

// linkedNames is every file name a page's text links or embeds, lowercased,
// as the vault worker reads them: what the page shows in its text rather
// than in its grid of attachments.
export function linkedNames(text: string): Set<string> {
  return new Set(linkedFiles(text).map((n) => n.toLowerCase()));
}

const embedLine = /^!\[([^\]\n]*)\]\(\s*(<[^>\n]+>|[^)\s]+)(?:\s+(?:"[^"\n]*"|'[^'\n]*'))?\s*\)$/;
const wikiEmbedLine = /^!\[\[([^\]|#^\n]+)((?:[#^|][^\]\n]*)?)\]\]$/;
// A size in an embed, Obsidian's way: |300 or |300x200 at the end of a
// Markdown embed's alt text, or of a wiki embed.
const sizeMark = /\|(\d{1,5})(?:x(\d{1,5}))?$/;

// An embed on a line of its own: the file it shows, lowercased, and the
// size it is shown at, in pixels, when it has one.
export interface EmbedLine {
  name: string;
  width?: number;
  height?: number;
}

function sizeOf(mark: string): Pick<EmbedLine, "width" | "height"> {
  const m = sizeMark.exec(mark);
  if (!m) return {};
  return { width: Number(m[1]), ...(m[2] && { height: Number(m[2]) }) };
}

// embedOn reads a line that embeds a file and nothing else: the line the
// editor shows as the image or video itself.
export function embedOn(line: string): EmbedLine | null {
  const t = line.trim();
  const md = embedLine.exec(t);
  if (md) {
    const name = nameOf(md[2]);
    return name ? { name: name.toLowerCase(), ...sizeOf(md[1]) } : null;
  }
  const wiki = wikiEmbedLine.exec(t);
  if (wiki) {
    const name = nameOf(wiki[1]);
    return name ? { name: name.toLowerCase(), ...sizeOf(wiki[2]) } : null;
  }
  return null;
}

// sized is an embed line shown width pixels wide, as Obsidian writes it
// (![|300](…), ![alt|300](…), ![[x.png|300]]), or at its own size with
// width null. A line that isn't one embed is left as it is.
export function sized(line: string, width: number | null): string {
  const mark = width === null ? "" : `|${Math.round(width)}`;
  const lead = line.length - line.trimStart().length;
  const head = line.slice(0, lead);
  const t = line.trim();
  const md = embedLine.exec(t);
  if (md) {
    const alt = md[1].replace(sizeMark, "");
    return `${head}![${alt}${mark}]${t.slice(md[1].length + 3)}`;
  }
  const wiki = wikiEmbedLine.exec(t);
  if (wiki) return `${head}![[${wiki[1]}${wiki[2].replace(sizeMark, "")}${mark}]]`;
  return line;
}

// insertion is the text that puts an attachment's line at pos, on a line
// of its own: a line break before it unless pos starts a line, and after
// it unless pos ends one.
export function insertion(doc: string, pos: number, line: string): string {
  const before = pos > 0 && doc[pos - 1] !== "\n" ? "\n" : "";
  const after = pos < doc.length && doc[pos] !== "\n" ? "\n" : "";
  return `${before}${line}${after}`;
}
