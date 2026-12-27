import { useSyncExternalStore } from "react";
import { pickOfDay } from "@/lib/daily";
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
// otherwise deal the days out again, today's included.
const held = deviceValue("home:quote-today");
export const holdLine = (date: string, line: string): void => held.save(`${date}\n${line}`);

// reminderOf is a date's line: one of the owner's, or a technique. One held
// for that date wins, while it is still in the list.
export function reminderOf(quotes: string[], techniques: boolean, date: string, kept?: string | null): Technique | undefined {
  const all = [...quotes.map((q): Technique => ({ do: q })), ...(techniques ? TECHNIQUES : [])];
  return all.find((t) => kept === `${date}\n${t.do}`) ?? all[pickOfDay(date, all.length, "quote")];
}

export const useReminder = (date: string): Technique | undefined => reminderOf(useQuotes(), useTechniques(), date, held.use());
