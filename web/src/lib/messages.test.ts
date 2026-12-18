import { describe, expect, it } from "vitest";
import { type CoreMessage, openOf, pathOf, popUpOf, withRead } from "./messages";

const now = Date.parse("2026-12-17T07:00:00Z");
const message = (id: string, minutesAgo: number, more: Partial<CoreMessage> = {}): CoreMessage => ({
  id, kind: "reminder", title: id, body: "", day: null, reminder_id: "r", card: null, read_at: null,
  created_at: new Date(now - minutesAgo * 60_000).toISOString(), ...more,
});

describe("popUpOf", () => {
  it("opens the earliest unread one from the last ten minutes", () => {
    const list = [message("new", 1), message("earlier", 5), message("old", 11), message("read", 7, { read_at: "x" })];
    expect(popUpOf(list, new Set(), now)?.id).toBe("earlier");
    expect(popUpOf(list, new Set(["earlier"]), now)?.id).toBe("new");
    expect(popUpOf(list, new Set(["earlier", "new"]), now)).toBeUndefined();
  });
});

it("reading counts down only what was unread", () => {
  const d = { messages: [message("a", 1), message("b", 2, { read_at: "x" })], unread: 4 };
  const after = withRead(d, ["a", "b", "gone"], "now");
  expect(after.unread).toBe(3);
  expect(after.messages.map((m) => m.read_at)).toEqual(["now", "x"]);
});

it("a quest message opens Home at its quests", () => {
  expect(openOf(message("a", 1, { kind: "quests_evening" }))).toEqual(["/dashboard", { state: { scrollTo: "quests" } }]);
  expect(openOf(message("a", 1, { kind: "quests_morning" }))).toEqual(["/dashboard", { state: { scrollTo: "quests" } }]);
  expect(openOf(message("a", 1))).toEqual(["/dashboard/kanban/reminders", {}]);
});

it("each kind opens its page", () => {
  const card = { id: "c", board_id: "b", done_column_id: null };
  expect([message("a", 1), message("a", 1, { card }), message("a", 1, { kind: "quests_morning" })].map(pathOf)).toEqual([
    "/dashboard/kanban/reminders", "/dashboard/kanban/b?card=c", "/dashboard",
  ]);
});
