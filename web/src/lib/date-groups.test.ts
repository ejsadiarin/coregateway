import { describe, expect, it } from "vitest";
import { dateGroups } from "@/lib/date-groups";
import type { KanbanCard, KanbanDue } from "@/types/kanban";

const card = (id: string, due: KanbanDue | null, status = "todo") => ({ id, due, status }) as unknown as KanbanCard;
const shape = (cards: KanbanCard[], today = "2026-12-29") =>
  dateGroups(cards, today).map((g) => [g.name, g.cards.map((k) => k.id)]);

describe("dateGroups", () => {
  it("gives each day of the coming week its own group, then months, then no date", () => {
    expect(
      shape([
        card("none", null),
        card("feb", { date: "2027-02-03" }),
        card("jan", { date: "2027-01-20" }),
        card("fri", { date: "2027-01-01" }),
        card("tomorrow", { date: "2026-12-30" }),
        card("today", { at: "2026-12-29T17:00:00+08:00" }),
        card("late", { date: "2026-12-20" }),
        card("old", { date: "2026-12-20" }, "done"),
      ]),
    ).toEqual([
      ["Overdue", ["late"]],
      ["Today", ["today"]],
      ["Tomorrow", ["tomorrow"]],
      ["Fri 1 Jan", ["fri"]],
      ["Later in January", ["jan"]],
      ["February 2027", ["feb"]],
      ["No date", ["none"]],
      ["Done earlier", ["old"]],
    ]);
  });

  it("sorts a day by time, whole-day cards first, and leaves undated ones as they were", () => {
    const at = (h: string) => ({ at: `2026-12-29T${h}:00+08:00` });
    expect(shape([card("5pm", at("17:00")), card("z", null), card("9am", at("09:00")), card("all day", { date: "2026-12-29" }), card("a", null)])).toEqual([
      ["Today", ["all day", "9am", "5pm"]],
      ["No date", ["z", "a"]],
    ]);
  });

  it("names the day a new card in the group takes, only where that is one day", () => {
    const groups = dateGroups([card("a", { date: "2026-12-30" }), card("b", { date: "2027-03-01" }), card("c", { date: "2026-12-01" })], "2026-12-29");
    expect(groups.map((g) => g.day)).toEqual([undefined, "2026-12-30", undefined]);
  });
});
