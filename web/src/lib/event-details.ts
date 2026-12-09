// An external calendar event's details, as its dialog shows them
// (coregateway#159): when it is, its description as plain text, and the
// links in that text.
import type { CalendarEvent } from "@/lib/calendar-feeds";
import { clockLabel } from "@/lib/format";
import { addDays, formatDay } from "@/lib/kanban-schedule";

// eventWhen says when an event is, in its owner's timezone: "Thu 10 Dec ·
// 1:00 PM – 1:30 PM", "Thu 10 Dec, 11:00 PM – Fri 11 Dec, 1:00 AM",
// "Thu 17 Dec – Sat 19 Dec · All day".
export function eventWhen(e: CalendarEvent, currentYear: number): string {
  const day = (d: string) => formatDay(d, currentYear);
  if (e.all_day) {
    // An all-day end is the day after its last.
    const last = addDays(e.end.slice(0, 10), -1);
    const first = e.start.slice(0, 10);
    return last > first ? `${day(first)} – ${day(last)} · All day` : `${day(first)} · All day`;
  }
  const [sd, st] = [e.start.slice(0, 10), e.start.slice(11, 16)];
  const [ed, et] = [e.end.slice(0, 10), e.end.slice(11, 16)];
  if (sd !== ed) return `${day(sd)}, ${clockLabel(st)} – ${day(ed)}, ${clockLabel(et)}`;
  return st === et ? `${day(sd)} · ${clockLabel(st)}` : `${day(sd)} · ${clockLabel(st)} – ${clockLabel(et)}`;
}

const htmlTag = /<\/?(a|b|br|div|em|font|html|body|i|li|ol|p|span|strong|u|ul)\b[^>]*>/i;
const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'", nbsp: " " };

// eventText is an event's description as plain text. Google sends one
// written in its editor as HTML; Outlook and Teams put links in angle
// brackets. Lines are kept, tags dropped, and a link's address kept beside
// its words.
export function eventText(description: string): string {
  let s = description.replace(/<(https?:\/\/[^\s<>]+)>/g, " $1 ");
  if (htmlTag.test(s)) {
    s = s
      .replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, label: string) => {
        const words = label.replace(/<[^>]*>/g, "").trim();
        return !words || words === href ? href : `${words} (${href})`;
      })
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|ul|ol)>|<(ul|ol)\b[^>]*>/gi, "\n")
      .replace(/<li\b[^>]*>/gi, "• ")
      .replace(/<[^>]*>/g, "");
  }
  s = s.replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (_, n: string) => entities[n]);
  return s
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export type TextPart = { text: string; href?: string };

// linkParts splits text into its plain runs and its web links, so the
// links can be opened. Punctuation closing a sentence stays out of a link.
export function linkParts(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let at = 0;
  for (const m of text.matchAll(/https?:\/\/[^\s<>"']+/g)) {
    const href = m[0].replace(/[.,;:!?)\]}*]+$/, "");
    if (m.index > at) parts.push({ text: text.slice(at, m.index) });
    parts.push({ text: href, href });
    at = m.index + href.length;
  }
  if (at < text.length) parts.push({ text: text.slice(at) });
  return parts;
}

// meetingName names the service a join link is for, for its button.
export function meetingName(link: string): string {
  let host = "";
  try {
    host = new URL(link).hostname.toLowerCase();
  } catch {
    return "";
  }
  const names: [string, string][] = [
    ["meet.google.com", "Google Meet"],
    ["teams.microsoft.com", "Teams"],
    ["teams.live.com", "Teams"],
    ["zoom.us", "Zoom"],
    ["zoomgov.com", "Zoom"],
    ["webex.com", "Webex"],
    ["whereby.com", "Whereby"],
    ["meet.jit.si", "Jitsi"],
  ];
  return names.find(([h]) => host === h || host.endsWith(`.${h}`))?.[1] ?? "";
}
