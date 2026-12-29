import { apiBaseUrl } from "@/lib/api";
import { isRedditPost } from "@/lib/link-preview";
import type { Note } from "@/types/feed";

// Saving a post or article as a page from its link (coregateway#287):
// coreban reads it and keeps its images. A site that doesn't let it is saved
// with text the owner pastes.

export interface SavedLink {
  note: Note;
  // Images coreban couldn't keep: the page links the originals.
  missing_images: number;
  // Videos kept only as a still and a link; an older coreban doesn't say.
  missing_videos?: number;
  // The page has only the title and link.
  no_text: boolean;
}

// Unreadable is a link coreban could open nothing of; its message says why.
export class Unreadable extends Error {}

// linkIn is the first web address in what was pasted: phones share a title
// or a sentence with it. One typed without https:// gets it.
export function linkIn(typed: string): string | null {
  const found = typed.match(/https?:\/\/[^\s<>"]+/i)?.[0] ?? (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(typed.trim()) ? `https://${typed.trim()}` : null);
  return found && URL.canParse(found) ? found : null;
}

// Reddit tells a server a post's title and no more.
export const needsPaste = (link: string) => isRedditPost(link);

export async function saveLink({ id, url, text }: { id: string; url: string; text?: string }): Promise<SavedLink> {
  let res: Response;
  try {
    res = await fetch(`${apiBaseUrl}/api/coreban/links/save`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ id, url, ...(text?.trim() && { text }) }),
    });
  } catch {
    throw new Error("Core can't be reached. Saving a link needs a connection.");
  }
  const body = await res.json().catch(() => null);
  if (res.ok) return body;
  const why = typeof body?.error === "string" ? body.error : null;
  if (res.status === 422) throw new Unreadable(why ?? "it can't be read");
  throw new Error(why ? `Couldn't save it: ${why}` : `Couldn't save it (${res.status}). Try again.`);
}

// lackOf says what a saved page is missing, or nothing.
export function lackOf(saved: SavedLink): string | null {
  if (saved.no_text) return "Saved the title and link only";
  const many = (n: number, what: string) => (n ? [`${n} ${what}${n === 1 ? "" : "s"}`] : []);
  const lost = [...many(saved.missing_images, "image"), ...many(saved.missing_videos ?? 0, "video")];
  const one = saved.missing_images + (saved.missing_videos ?? 0) === 1;
  return lost.length ? `Saved. ${lost.join(" and ")} couldn't be copied, so the page links ${one ? "it" : "them"}` : null;
}
