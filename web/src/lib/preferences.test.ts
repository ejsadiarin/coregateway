import { describe, expect, it } from "vitest";
import { applyPreferences, PREFERENCE_KEYS, readPreferences } from "@/lib/preferences";

function memoryStorage(init: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(init));
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

describe("readPreferences", () => {
  it("reads only the preference keys that are set, never caches or sign-in state", () => {
    const s = memoryStorage({
      "core-theme": "paper",
      "kanban-open-default": "on",
      "core-exchange-rates": "{}",
      "core.signed-in": "1",
      "coreban.feed.shown": "{}",
    });
    expect(readPreferences(s)).toEqual({ "core-theme": "paper", "kanban-open-default": "on" });
  });
});

describe("applyPreferences", () => {
  it("writes the known keys with string values and counts them", () => {
    const s = memoryStorage();
    const n = applyPreferences(
      { "core-theme": "paper", "kanban-default-board-calendars": "on", "core.signed-in": "1", "kanban-view": 3 },
      s,
    );
    expect(n).toBe(2);
    expect(s.getItem("core-theme")).toBe("paper");
    expect(s.getItem("kanban-default-board-calendars")).toBe("on");
    expect(s.getItem("core.signed-in")).toBeNull();
    expect(s.getItem("kanban-view")).toBeNull();
  });

  it("ignores anything that isn't an object", () => {
    expect(applyPreferences(["core-theme"], memoryStorage())).toBe(0);
    expect(applyPreferences(null, memoryStorage())).toBe(0);
  });
});

// Every key the app names for the browser's storage is in the list, or here,
// left out on purpose: caches, sign-in state, and where the owner was.
const LEFT_OUT = [
  "core-exchange-rates",
  "core-reloaded-at",
  "core.last-account",
  "core.signed-in",
  "core:home-sky",
  "coreban.feed.shown",
  "home:weather",
  "money:rest-open",
  "money:told",
  "palette:recent",
  "push:on-for",
  "speaking:ladder",
];

describe("PREFERENCE_KEYS", () => {
  it("has every stored setting", () => {
    const files = import.meta.glob("../**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
    const named = Object.entries(files)
      .filter(([path]) => !path.includes(".test."))
      .flatMap(([, text]) =>
        [...text.matchAll(/[sS]torage\??\.[gs]etItem\((\w+)[,)]/g)].flatMap(([, name]) => new RegExp(`const ${name} = "([^"]+)"`).exec(text)?.[1] ?? []),
      );
    expect(named.length).toBeGreaterThan(20);
    const listed = new Set([...PREFERENCE_KEYS.map((p) => p.key), ...LEFT_OUT]);
    expect(named.filter((k) => !listed.has(k))).toEqual([]);
  });
});
