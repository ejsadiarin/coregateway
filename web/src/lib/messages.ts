import { apiBaseUrl } from "@/lib/api";

// Messages (coregateway#212): what Core told the owner, kept 90 days. The
// bell, the pop-up and the Status page show the same ones, and reading one
// anywhere reads it everywhere.

export type MessageKind = "quests_morning" | "quests_evening" | "quests_cleared" | "reminder" | "money";

export interface CoreMessage {
  id: string;
  kind: MessageKind;
  title: string;
  body: string;
  // A quest message's date.
  day: string | null;
  reminder_id: string | null;
  // A reminder's card, where it is now; null once it is gone.
  card: { id: string; board_id: string; done_column_id: string | null } | null;
  created_at: string;
  read_at: string | null;
}

export interface Messages {
  messages: CoreMessage[];
  unread: number;
}

export const messagesKey = ["messages"] as const;
const url = `${apiBaseUrl}/api/coreban/messages`;

export async function fetchMessages(limit = 50): Promise<Messages> {
  const res = await fetch(`${url}?limit=${limit}`, { credentials: "include" });
  if (!res.ok) throw new Error(`Couldn't load your messages (error ${res.status}).`);
  return res.json();
}

export async function markMessagesRead(ids: string[]): Promise<void> {
  const res = await fetch(`${url}/read`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ ids }),
  });
  if (!res.ok) throw new Error(`Couldn't mark them read (error ${res.status}).`);
}

// withRead is the messages once ids are read.
export function withRead(d: Messages, ids: string[], at: string): Messages {
  let read = 0;
  const messages = d.messages.map((m) => {
    if (m.read_at || !ids.includes(m.id)) return m;
    read++;
    return { ...m, read_at: at };
  });
  return { messages, unread: Math.max(0, d.unread - read) };
}

// How long after it was made a message may still open as the pop-up.
export const POP_UP_FOR_MS = 10 * 60 * 1000;

// popUpOf is the message to open now: unread, new, not closed on this
// device, and the earliest of several, so they open in the order they came.
export function popUpOf(messages: CoreMessage[], closed: ReadonlySet<string>, now: number): CoreMessage | undefined {
  return messages
    // One about money is a banner on Home and Money already.
    .filter((m) => m.kind !== "money" && !m.read_at && !closed.has(m.id) && now - Date.parse(m.created_at) < POP_UP_FOR_MS)
    .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))[0];
}

// kindLabel names what a message is about.
export const kindLabel = (kind: MessageKind) => (kind === "reminder" ? "Reminder" : kind === "money" ? "Money" : "Daily quests");

// QUESTS is the place on Home a quest message opens at: Home's Daily quests,
// brought into view whether Home is open already or scrolled
// (coregateway#221). It goes in the navigation's state as scrollTo.
export const QUESTS = "quests";

// openOf is where a message opens: its page, and for a quest message the
// state that brings Home's quests into view.
export function openOf(m: CoreMessage): [string, { state?: { scrollTo: string } }] {
  return [pathOf(m), m.kind === "quests_morning" || m.kind === "quests_evening" ? { state: { scrollTo: QUESTS } } : {}];
}

// pathOf is the page a message opens.
export function pathOf(m: CoreMessage): string {
  if (m.kind === "quests_cleared") return "/dashboard/status";
  if (m.kind === "money") return "/dashboard/budget?view=plan";
  if (m.kind !== "reminder") return "/dashboard";
  return m.card ? `/dashboard/kanban/${m.card.board_id}?card=${m.card.id}` : "/dashboard/kanban/reminders";
}
