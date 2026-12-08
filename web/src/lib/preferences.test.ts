import { describe, expect, it } from "vitest";
import { applyPreferences, readPreferences } from "@/lib/preferences";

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
