// The Boards page's list: how a card says when a board changed (#112).

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// shortAgo says when, short enough for one line on a phone: "now", "2m ago",
// "3h ago", "4d ago", then the date ("Nov 3"), with the year only when it
// isn't this one.
export function shortAgo(when: Date, now: Date = new Date()): string {
  const ms = now.getTime() - when.getTime();
  if (ms < MINUTE) return "now";
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)}m ago`;
  if (ms < DAY) return `${Math.floor(ms / HOUR)}h ago`;
  if (ms < 7 * DAY) return `${Math.floor(ms / DAY)}d ago`;
  return when.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(when.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
}

export type BoardSort = "edited" | "title";

// listBoards is what the Boards page shows (#113): the boards whose title
// holds every word searched for, newest first or by title.
export function listBoards<B extends { title: string; updated_at: string }>(
  boards: readonly B[],
  { query, sort }: { query: string; sort: BoardSort },
): B[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = boards.filter((b) => {
    const title = b.title.toLowerCase();
    return words.every((w) => title.includes(w));
  });
  return sort === "title"
    ? found.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }))
    : found.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at));
}
