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
