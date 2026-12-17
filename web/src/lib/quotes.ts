import { useSyncExternalStore } from "react";
import { pickOfDay } from "@/lib/daily";

// "Core reminds you" (coregateway#210): one line a day on Home, from a list
// the owner keeps in Settings, on this device. It starts with the ones in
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

// saveQuotes keeps the list; an empty one shows no line on Home.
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

export const quoteOf = (quotes: string[], date: string): string | undefined => quotes[pickOfDay(date, quotes.length, "quote")];
