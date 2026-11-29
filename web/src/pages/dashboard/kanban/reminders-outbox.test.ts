import { describe, expect, it } from "vitest";
import type { KanbanReminder } from "@/types/kanban";
import {
  queuedReminder,
  reminderCreateItem,
  reminderDeleteItem,
  reminderEditItem,
  withQueuedReminders,
} from "./reminders-outbox";

const now = new Date("2026-11-29T09:00:00.000Z");
const at = now.toISOString();
let seq = 0;
const build = <T>(f: (seq: number) => T) => f(seq++);

const reminder = (over: Partial<KanbanReminder> = {}): KanbanReminder => ({
  id: "r1",
  message: "Renew the cert",
  schedule: { kind: "once", at: "2026-11-30T01:00:00.000Z" },
  next_fire_at: "2026-11-30T01:00:00.000Z",
  paused: null,
  last_delivery: null,
  card: null,
  created_at: at,
  updated_at: at,
  ...over,
});

describe("nextFireAt", () => {
  it("keeps a one-off's moment", () => {
    const made = new Date("2026-11-29T08:00:00.000Z");
    expect(nextFire("2026-11-29T10:00:00.000Z", made)).toBe("2026-11-29T10:00:00.000Z");
  });

  it("finds the next daily, weekly and every-N-days moment after it was made", () => {
    const made = new Date("2026-11-29T08:30:00");
    const daily = queuedReminder({ id: "r", message: "x", schedule: { kind: "daily", time: "09:00" }, now: made });
    expect(daily.next_fire_at).toBe(new Date("2026-11-29T09:00:00").toISOString());

    const weekly = queuedReminder({
      id: "w",
      message: "x",
      schedule: { kind: "weekly", time: "09:00", weekdays: ["FR"] },
      now: made,
    });
    expect(new Date(weekly.next_fire_at!).getDay()).toBe(5);

    const every = queuedReminder({
      id: "e",
      message: "x",
      schedule: { kind: "every", time: "07:00", days: 3, from: "2026-11-27" },
      now: made,
    });
    expect(every.next_fire_at).toBe(new Date("2026-11-30T07:00:00").toISOString());
  });
});

function nextFire(iso: string, made: Date) {
  return queuedReminder({
    id: "o",
    message: "x",
    schedule: { kind: "once", at: iso },
    now: made,
  }).next_fire_at;
}

describe("reminder items", () => {
  it("waits for its card and keeps the web's id", () => {
    const card = { id: "k1", board_id: "b1", title: "Fix the NAS" };
    const r = reminder({ card });
    const item = build((s) =>
      reminderCreateItem({ account: "u1", reminder: r, schedule: { kind: "once", at: r.schedule.kind === "once" ? r.schedule.at : "" }, now, seq: s }),
    );
    expect(item).toMatchObject({
      id: "r1",
      kind: "kanban-reminder",
      method: "POST",
      path: "/api/coreban/reminders",
      after: ["k1"],
    });
    expect(item.body).toMatchObject({ id: "r1", card_id: "k1", message: "Renew the cert" });
  });

  it("edits and deletes under their own keys, after the reminder", () => {
    const r = reminder();
    const edit = build((s) =>
      reminderEditItem({ account: "u1", reminder: { ...r, message: "New" }, edit: { message: "New" }, now, seq: s }),
    );
    expect(edit).toMatchObject({ kind: "kanban-reminder-edit", method: "PATCH", after: ["r1"] });
    expect(edit.body).toMatchObject({ message: "New", edited_at: at });
    const del = build((s) => reminderDeleteItem({ account: "u1", reminder: r, now, seq: s }));
    expect(del).toMatchObject({ kind: "kanban-reminder-delete", method: "DELETE", after: ["r1"] });
  });
});

describe("withQueuedReminders", () => {
  it("shows a create waiting, an edit on top, and a delete gone", () => {
    const r = reminder();
    const create = build((s) =>
      reminderCreateItem({ account: "u1", reminder: r, schedule: { kind: "once", at: "2026-11-30T01:00:00.000Z" }, now, seq: s }),
    );
    let list = withQueuedReminders(undefined, [create])!;
    expect(list).toMatchObject([{ id: "r1", queued: { state: "waiting" } }]);

    const edited = { ...r, message: "Later" };
    const edit = build((s) =>
      reminderEditItem({ account: "u1", reminder: edited, edit: { message: "Later" }, now, seq: s }),
    );
    list = withQueuedReminders(list, [create, edit])!;
    expect(list[0].message).toBe("Later");

    const del = build((s) => reminderDeleteItem({ account: "u1", reminder: edited, now, seq: s }));
    expect(withQueuedReminders(list, [create, edit, del])).toEqual([]);
  });

  it("keeps a refused delete as couldn't send, and filters a card's list", () => {
    const card = { id: "k1", board_id: "b1", title: "Fix the NAS" };
    const r = reminder({ card });
    const del = build((s) => ({
      ...reminderDeleteItem({ account: "u1", reminder: r, now, seq: s }),
      state: "refused" as const,
      reason: "card not found",
      status: 404,
    }));
    const list = withQueuedReminders([r], [del], "k1")!;
    expect(list).toMatchObject([{ id: "r1", queued: { state: "refused", reason: "card not found" } }]);
    expect(withQueuedReminders([r], [del], "other")).toEqual([]);
  });
});

describe("a waiting edit of a reminder coreban has", () => {
  it("is marked as an edit, and shows only what it changed", () => {
    const served = reminder({ message: "Old", next_fire_at: "2026-11-30T01:00:00.000Z" });
    const edit = build((s) =>
      reminderEditItem({ account: "u1", reminder: { ...served, message: "New" }, edit: { message: "New" }, now, seq: s }),
    );
    const newer = { ...served, next_fire_at: "2026-12-01T01:00:00.000Z" };
    const [r] = withQueuedReminders([newer], [edit])!;
    expect(r).toMatchObject({ message: "New", next_fire_at: "2026-12-01T01:00:00.000Z", queued: { edit: true } });
  });
});
