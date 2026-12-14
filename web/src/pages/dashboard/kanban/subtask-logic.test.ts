import { describe, expect, it } from "vitest";
import type { KanbanCard, KanbanStatus } from "@/types/kanban";
import { byStatus, parentOptions, subtaskOptions, under } from "./subtask-logic";

const card = (id: string, status: KanbanStatus = "todo", parent_id: string | null = null): KanbanCard => ({
  id,
  board_id: "b",
  column_id: "c",
  status,
  title: id,
  description: "",
  labels: [],
  due: null,
  archived_at: null,
  created_at: "",
  updated_at: "",
  parent_id,
});

describe("byStatus", () => {
  it("puts In progress first, then Todo, then Done, keeping board order", () => {
    const got = byStatus([card("a", "done"), card("b", "todo"), card("c", "in_progress"), card("d", "todo"), card("e", "in_progress")]);
    expect(got.map((k) => k.id)).toEqual(["c", "e", "b", "d", "a"]);
  });
});

describe("nested links", () => {
  // epic > ctp > sign; other stands alone.
  const cards = [card("epic"), card("ctp", "todo", "epic"), card("sign", "done", "ctp"), card("other", "in_progress")];
  const get = (id: string) => cards.find((k) => k.id === id)!;

  it("finds a card under another at any depth", () => {
    expect(under("sign", "epic", cards)).toBe(true);
    expect(under("epic", "sign", cards)).toBe(false);
  });

  it("never offers a card's own subtask as its parent", () => {
    expect(parentOptions(get("epic"), cards).map((k) => k.id)).toEqual(["other"]);
    expect(parentOptions(get("sign"), cards).map((k) => k.id)).toEqual(["other", "epic"]);
  });

  it("never offers a card's ancestors as its subtasks", () => {
    expect(subtaskOptions(get("sign"), cards).map((k) => k.id)).toEqual(["other"]);
    expect(subtaskOptions(get("epic"), cards).map((k) => k.id)).toEqual(["other", "sign"]);
  });
});
