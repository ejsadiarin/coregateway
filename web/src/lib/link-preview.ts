// Link previews under a note (YouTube and Reddit links): a thumbnail and
// title for a YouTube video, read straight from YouTube, and a Reddit
// post's title, subreddit and author, read through coreban (Reddit doesn't
// let a browser read it). Nothing is uploaded or stored on the server: the
// device keeps what it was shown (last-seen data, and the service worker's
// thumbnail cache), and without either a preview reads as plain text.
import { apiBaseUrl } from "@/lib/api";
import { splitLinks } from "@/lib/feed";

export type LinkTarget = { site: "youtube"; id: string; url: string } | { site: "reddit"; url: string };

export interface LinkPreview {
  title?: string;
  // The channel, or the post's author.
  author?: string;
  subreddit?: string;
}

// How many links of one note get a preview.
export const MAX_PREVIEWS = 3;

const youTubeHosts = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);
const videoId = /^[A-Za-z0-9_-]{11}$/;

// youTubeId reads a video's id from a link to it: watch?v=, youtu.be,
// Shorts, live and embed links.
export function youTubeId(link: string): string | null {
  let u: URL;
  try {
    u = new URL(link);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  const host = u.hostname.toLowerCase();
  let id: string | null = null;
  if (host === "youtu.be") {
    id = u.pathname.split("/")[1] ?? null;
  } else if (youTubeHosts.has(host)) {
    const parts = u.pathname.split("/").filter(Boolean);
    if (parts[0] === "watch") id = u.searchParams.get("v");
    else if (["shorts", "live", "embed", "v"].includes(parts[0] ?? "")) id = parts[1] ?? null;
  }
  return id && videoId.test(id) ? id : null;
}

const redditHost = (host: string) => host === "reddit.com" || host.endsWith(".reddit.com") || host === "redd.it";

// isRedditPost says link is a Reddit post (or a share link to one); coreban
// has the last word on which it reads.
export function isRedditPost(link: string): boolean {
  let u: URL;
  try {
    u = new URL(link);
  } catch {
    return false;
  }
  if ((u.protocol !== "https:" && u.protocol !== "http:") || !redditHost(u.hostname.toLowerCase())) return false;
  if (u.hostname.toLowerCase() === "redd.it") return /^\/[a-z0-9]+\/?$/.test(u.pathname);
  return /\/comments\/[a-z0-9]+/.test(u.pathname) || /^\/r\/\w+\/s\/\w+\/?$/.test(u.pathname);
}

// subredditOf names a post's subreddit from its link, for when nothing
// more could be read.
export function subredditOf(link: string): string | undefined {
  try {
    return new URL(link).pathname.match(/^\/r\/(\w+)\//)?.[1];
  } catch {
    return undefined;
  }
}

// previewTargets lists the links in a note's text that get a preview, each
// once, in the order written, at most MAX_PREVIEWS.
export function previewTargets(text: string): LinkTarget[] {
  const out: LinkTarget[] = [];
  const seen = new Set<string>();
  for (const piece of splitLinks(text)) {
    if (!piece.href) continue;
    const id = youTubeId(piece.href);
    const target: LinkTarget | null = id
      ? { site: "youtube", id, url: piece.href }
      : isRedditPost(piece.href)
        ? { site: "reddit", url: piece.href }
        : null;
    if (!target) continue;
    const key = target.site === "youtube" ? `yt:${target.id}` : target.url;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(target);
    if (out.length === MAX_PREVIEWS) break;
  }
  return out;
}

// thumbnailUrl is a video's 320×180 thumbnail: small, and enough to know it.
export const thumbnailUrl = (id: string) => `https://i.ytimg.com/vi/${id}/mqdefault.jpg`;

// The key a preview is kept under (last-seen data, coregateway ADR-0009).
export const linkPreviewKey = (t: LinkTarget) =>
  ["links", "preview", t.site === "youtube" ? `youtube:${t.id}` : t.url] as const;

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

export async function fetchLinkPreview(t: LinkTarget): Promise<LinkPreview> {
  if (t.site === "youtube") {
    const watch = `https://www.youtube.com/watch?v=${t.id}`;
    const res = await fetch(`https://www.youtube.com/oembed?${new URLSearchParams({ url: watch, format: "json" })}`, {
      credentials: "omit",
      referrerPolicy: "no-referrer",
    });
    if (!res.ok) throw new Error(`YouTube answered ${res.status}`);
    const body = await res.json();
    return { title: text(body?.title), author: text(body?.author_name) };
  }
  const res = await fetch(`${apiBaseUrl}/api/coreban/links/preview?${new URLSearchParams({ url: t.url })}`, {
    credentials: "include",
  });
  if (!res.ok) throw new Error(`the preview answered ${res.status}`);
  const body = await res.json();
  return { title: text(body?.title), author: text(body?.author), subreddit: text(body?.subreddit) };
}
