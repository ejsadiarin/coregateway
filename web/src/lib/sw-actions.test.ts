// The service worker builds Snooze and Done Outbox items itself (it can't
// import the app's builders: public/sw.js is a plain script). These tests
// load it and check its items match what the app builds for the same
// writes, so the page shows them and the queue sends them alike
// (coreban#57).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import { describe, expect, it } from "vitest";
import type { OutboxItem } from "@/lib/outbox";
import { queuedReminder, reminderCreateItem } from "@/pages/dashboard/kanban/reminders-outbox";
import { kanbanCardMoveItem } from "@/pages/dashboard/kanban/kanban-outbox";

type Payload = Record<string, string>;
type Builder = (account: string, p: Payload, now: Date, unique: string) => OutboxItem;

function loadWorker(): { snoozeItem: Builder; doneItem: Builder } {
  const source = readFileSync(resolve(__dirname, "../../public/sw.js"), "utf8");
  const context = vm.createContext({
    self: { addEventListener: () => {}, location: { origin: "https://core.test" } },
    caches: {},
    indexedDB: {},
    URL,
    URLSearchParams,
    Response: class {},
    console,
  });
  vm.runInContext(source, context);
  return context as unknown as { snoozeItem: Builder; doneItem: Builder };
}

const { snoozeItem, doneItem } = loadWorker();
const account = "11111111-1111-1111-1111-111111111111";
const now = new Date("2026-12-07T04:00:00.000Z");
const payload: Payload = {
  owner: account,
  reminder_id: "22222222-2222-2222-2222-222222222222",
  message: "Fix the gate",
  card_id: "33333333-3333-3333-3333-333333333333",
  board_id: "44444444-4444-4444-4444-444444444444",
  done_column_id: "55555555-5555-5555-5555-555555555555",
};

describe("the service worker's Snooze", () => {
  it("queues a one-off reminder ten minutes on, as the app queues a new reminder", () => {
    const id = "66666666-6666-6666-6666-666666666666";
    const got = snoozeItem(account, payload, now, id);
    const at = "2026-12-07T04:10:00.000Z";
    const reminder = queuedReminder({
      id,
      message: payload.message,
      schedule: { kind: "once", at },
      card: { id: payload.card_id, board_id: payload.board_id, title: "" },
      now,
    });
    const want = reminderCreateItem({ account, reminder, schedule: { kind: "once", at }, now, seq: 0 });
    // The app waits for the card (made offline, it may not be sent yet);
    // a card a reminder fired for is already in coreban.
    expect(JSON.parse(JSON.stringify(got))).toEqual({ ...want, after: [] });
  });

  it("leaves the card out for a reminder on no card", () => {
    const got = snoozeItem(account, { ...payload, card_id: "", board_id: "" }, now, "x");
    expect(got.body).not.toHaveProperty("card_id");
    expect((got.shows as { reminder: { card: unknown } }).reminder.card).toBeNull();
  });
});

describe("the service worker's Done", () => {
  it("queues the card's move to its board's Done column, as the card editor does", () => {
    const got = doneItem(account, payload, now, "u");
    const want = kanbanCardMoveItem({
      account,
      boardId: payload.board_id,
      cardId: payload.card_id,
      columnId: payload.done_column_id,
      index: Number.MAX_SAFE_INTEGER,
      now,
      seq: 0,
    });
    // Record ids differ only in their random part.
    const { key, id, after, ...rest } = JSON.parse(JSON.stringify(got));
    const { key: wantKey, id: wantId, after: _, ...wantRest } = want;
    expect(rest).toEqual(wantRest);
    expect(id.split(":").slice(0, 2)).toEqual(wantId.split(":").slice(0, 2));
    expect(key).toBe(`${account}:${id}`);
    expect(wantKey.startsWith(`${account}:${payload.card_id}:move:`)).toBe(true);
    expect(after).toEqual([]);
  });
});

// showPush runs the worker's push handler as the browser would and returns
// the options it shows the notification with.
let told: unknown[] = [];
async function showPush(userAgent: string, payload: object): Promise<Record<string, unknown>> {
  const source = readFileSync(resolve(__dirname, "../../public/sw.js"), "utf8");
  const handlers: Record<string, (event: unknown) => void> = {};
  told = [];
  let shown: Record<string, unknown> = {};
  let done: Promise<unknown> = Promise.resolve();
  const self = {
    addEventListener: (type: string, handler: (event: unknown) => void) => (handlers[type] = handler),
    location: { origin: "https://core.test" },
    navigator: { userAgent },
    clients: { matchAll: async () => [{ postMessage: (m: unknown) => told.push(m) }] },
    registration: {
      showNotification: async (_title: string, options: Record<string, unknown>) => {
        shown = options;
      },
    },
  };
  vm.runInContext(source, vm.createContext({ self, caches: {}, indexedDB: {}, URL, URLSearchParams, console }));
  handlers.push({ data: { json: () => payload }, waitUntil: (p: Promise<unknown>) => (done = p) });
  await done;
  return shown;
}

describe("the service worker's notification", () => {
  const android = "Mozilla/5.0 (Linux; Android 10; K) Chrome/143.0.0.0 Mobile Safari/537.36";
  const desktop = "Mozilla/5.0 (X11; Linux x86_64) Chrome/143.0.0.0 Safari/537.36";

  it("doesn't ring over ntfy's on an Android phone, which would cut its long vibration short", async () => {
    const shown = await showPush(android, { tag: "reminder-1", level: "emergency", alerted: true });
    expect(shown).toMatchObject({ silent: true, renotify: false, tag: "reminder-1" });
  });

  it("offers nothing to snooze on a quest message, and tells open pages", async () => {
    expect((await showPush(android, { tag: "quests", quests: true })).actions).toEqual([]);
    expect(told).toEqual(["changed"]);
  });

  it("rings on Android when ntfy didn't take it, and on a computer either way", async () => {
    expect(await showPush(android, { tag: "reminder-1" })).toMatchObject({ silent: false, renotify: true });
    expect(await showPush(desktop, { tag: "reminder-1", alerted: true })).toMatchObject({ silent: false, renotify: true });
  });
});
