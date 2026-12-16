// Things picked by the date: the same all day and on every device, and
// different from one day to the next.

// dayNumber counts days, so consecutive dates are consecutive numbers.
export const dayNumber = (date: string): number => Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

// weekdayOf is a date's ISO weekday: Monday is 1.
export const weekdayOf = (date: string): number => (((dayNumber(date) + 3) % 7) + 7) % 7 + 1;

export const addDays = (date: string, n: number): string =>
  new Date((dayNumber(date) + n) * 86_400_000).toISOString().slice(0, 10);

// dateIn is the calendar date at a moment in a timezone.
export function dateIn(timezone: string | undefined, at: Date): string {
  const parts = (timeZone?: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);
  try {
    return parts(timezone);
  } catch {
    // A zone this browser doesn't know: the device's own.
    return parts();
  }
}

// seeded is a small repeatable random source (mulberry32): the same seed
// always gives the same numbers, each from 0 up to 1.
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// hash turns a name into a seed, so two pickers don't move in step.
export function hash(name: string): number {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  return h >>> 0;
}

function shuffled(size: number, seed: number): number[] {
  const random = seeded(seed);
  const order = Array.from({ length: size }, (_, i) => i);
  for (let i = size - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

// pickOfDay is which of size things a date gets. Every one comes round once
// before any repeats, in a new order each time, and never the same one two
// days running.
export function pickOfDay(date: string, size: number, name: string): number {
  if (size < 2) return 0;
  const day = dayNumber(date);
  if (size === 2) return ((day % 2) + 2) % 2;
  const round = Math.floor(day / size);
  const at = day - round * size;
  const order = (n: number) => shuffled(size, hash(`${name}:${n}`));
  const now = order(round);
  // Only the first two ever swap, so the last round's last is its own.
  if (now[0] === order(round - 1)[size - 1]) [now[0], now[1]] = [now[1], now[0]];
  return now[at];
}
