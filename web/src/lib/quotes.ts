import { useEffect, useMemo, useSyncExternalStore } from "react";
import { addDays, pickOfDay } from "@/lib/daily";
import { deviceSwitch, deviceValue } from "@/lib/device-switch";
import { TECHNIQUES, type Technique } from "@/lib/techniques";

// "Core reminds you" (coregateway#210): one line a day on Home, from a list
// the owner keeps on its own page, on this device, taking turns with the work
// techniques (lib/techniques.ts) unless they are switched off. It starts with the ones in
// PERSONAL_NOTE.md.
export const STARTING_QUOTES = [
  "Keep learning on your own, and keep your fundamentals strong.",
  "Programming is just moving data around and managing state.",
  "Change jobs for the growth, not only the title.",
  "Your work has to be seen before it can be valued. Tell people what you did.",
];

const KEY = "home:quotes";
const listeners = new Set<() => void>();
let cached: { raw: string | null; value: string[] } = { raw: null, value: STARTING_QUOTES };

function read(): string[] {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    // Storage blocked: the starting ones.
  }
  if (raw !== cached.raw) cached = { raw, value: raw === null ? STARTING_QUOTES : linesOf(raw) };
  return cached.value;
}

// linesOf is what was typed or pasted, one a line.
export const linesOf = (text: string): string[] => text.split("\n").map((l) => l.trim()).filter(Boolean);

// saveQuotes keeps the list; with an empty one, only the techniques show.
// It says whether the list was kept: a browser can block storage.
export function saveQuotes(lines: string[]): boolean {
  try {
    if (lines.join("\n") === STARTING_QUOTES.join("\n")) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, lines.join("\n"));
  } catch {
    // Storage blocked: the list stays as it was.
    return false;
  }
  listeners.forEach((l) => l());
  return true;
}

// addQuotes puts what was typed, one a line, after the lines already there,
// skipping any the list has.
export const addQuotes = (text: string): boolean => saveQuotes([...new Set([...read(), ...linesOf(text)])]);

export function useQuotes(): string[] {
  return useSyncExternalStore((onChange) => {
    listeners.add(onChange);
    return () => void listeners.delete(onChange);
  }, read);
}

// Work techniques are on until switched off, on this device.
const techniquesSwitch = deviceSwitch("home:techniques-off");
export const useTechniques = techniquesSwitch.use;
export const saveTechniques = techniquesSwitch.save;

// The day's line stays put while the list changes: adding one would
// otherwise deal the days out again, today's included. Refresh changes it.
const held = deviceValue("home:quote-today");
export const holdLine = (date: string, line: string): void => held.save(`${date}\n${line}`);

// What this device has shown, the latest last, so neither the next day nor a
// refresh brings back a line from just before.
const shown = deviceValue("home:quote-seen");
const MOST_SHOWN = 200;
const listOf = (raw: string | null): string[] => (raw ? raw.split("\n") : []);
const show = (line: string): void => shown.save([...listOf(shown.get()).filter((l) => l !== line), line].slice(-MOST_SHOWN).join("\n"));

const linesFor = (quotes: string[], techniques: boolean): Technique[] => [...quotes.map((q): Technique => ({ do: q })), ...(techniques ? TECHNIQUES : [])];
// lately is the last four in five of them that were shown: some are always
// left to choose from.
function lately(all: Technique[], seen: string[]): Set<string> {
  const known = new Set(all.map((t) => t.do));
  const last = seen.filter((l) => known.has(l));
  return new Set(last.slice(Math.max(0, last.length - Math.floor(known.size * 0.8))));
}

// reminderOf is a date's line: one of the owner's, or a technique. One held
// for that date wins, while it is still in the list; else the first the
// date's deal comes to that wasn't shown lately.
export function reminderOf(quotes: string[], techniques: boolean, date: string, kept?: string | null, seen: string[] = []): Technique | undefined {
  const all = linesFor(quotes, techniques);
  const holds = all.find((t) => kept === `${date}\n${t.do}`);
  if (holds || all.length === 0) return holds;
  const old = lately(all, seen);
  for (let i = 0; old.size > 0 && i < all.length * 2; i++) {
    const next = all[pickOfDay(addDays(date, i), all.length, "quote")];
    if (!old.has(next.do)) return next;
  }
  return all[pickOfDay(date, all.length, "quote")];
}

// anotherOf is a line to show instead of the one there, any that wasn't shown
// lately; undefined when there is no other.
export function anotherOf(quotes: string[], techniques: boolean, now: string | undefined, seen: string[], random = Math.random): Technique | undefined {
  const all = linesFor(quotes, techniques);
  const old = lately(all, seen);
  const others = all.filter((t) => t.do !== now);
  const fresh = others.filter((t) => !old.has(t.do));
  const from = fresh.length > 0 ? fresh : others;
  return from[Math.floor(random() * from.length)];
}

// useReminder is the date's line, held from when it is first shown, and
// another, which changes it for the rest of the day; left out with nothing to
// change to.
export function useReminder(date: string): { line: Technique | undefined; another?: () => void } {
  const [quotes, techniques, kept, seen] = [useQuotes(), useTechniques(), held.use(), shown.use()];
  const line = useMemo(() => reminderOf(quotes, techniques, date, kept, listOf(seen)), [quotes, techniques, date, kept, seen]);
  const now = line?.do;
  useEffect(() => {
    if (now === undefined || kept === `${date}\n${now}`) return;
    holdLine(date, now);
    show(now);
  }, [date, now, kept]);
  const another = () => {
    const next = anotherOf(quotes, techniques, now, listOf(shown.get()));
    if (!next) return;
    holdLine(date, next.do);
    show(next.do);
  };
  return { line, another: linesFor(quotes, techniques).some((t) => t.do !== now) ? another : undefined };
}
