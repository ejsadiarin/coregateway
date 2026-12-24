import { useSyncExternalStore } from "react";
import { pickOfDay } from "@/lib/daily";
import { TECHNIQUES, type Technique } from "@/lib/techniques";

// "Core reminds you" (coregateway#210): one line a day on Home, from a list
// the owner keeps in Settings, on this device, taking turns with the work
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

// linesOf is a list as typed, one a line.
export const linesOf = (text: string): string[] => text.split("\n").map((l) => l.trim()).filter(Boolean);

// saveQuotes keeps the list; with an empty one, only the techniques show.
export function saveQuotes(text: string): void {
  const lines = linesOf(text);
  try {
    if (lines.join("\n") === STARTING_QUOTES.join("\n")) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, lines.join("\n"));
  } catch {
    // Storage blocked: the list stays as it was.
  }
  listeners.forEach((l) => l());
}

export function useQuotes(): string[] {
  return useSyncExternalStore((onChange) => {
    listeners.add(onChange);
    return () => void listeners.delete(onChange);
  }, read);
}

// Work techniques are on until switched off, on this device.
const TECHNIQUES_OFF = "home:techniques-off";

function readTechniques(): boolean {
  try {
    return localStorage.getItem(TECHNIQUES_OFF) === null;
  } catch {
    return true;
  }
}

export function saveTechniques(on: boolean): void {
  try {
    if (on) localStorage.removeItem(TECHNIQUES_OFF);
    else localStorage.setItem(TECHNIQUES_OFF, "1");
  } catch {
    // Storage blocked: they stay as they were.
  }
  listeners.forEach((l) => l());
}

export function useTechniques(): boolean {
  return useSyncExternalStore((onChange) => {
    listeners.add(onChange);
    return () => void listeners.delete(onChange);
  }, readTechniques);
}

// reminderOf is a date's line: one of the owner's, or a technique.
export function reminderOf(quotes: string[], techniques: boolean, date: string): Technique | undefined {
  const all = [...quotes.map((q): Technique => ({ do: q })), ...(techniques ? TECHNIQUES : [])];
  return all[pickOfDay(date, all.length, "quote")];
}
