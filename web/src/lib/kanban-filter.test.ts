import { describe, expect, it } from "vitest";

import { boardColumns, cardMatches, filterColumns, isFiltering, noFilter } from "@/lib/kanban-filter";
import type { KanbanCard, KanbanColumn } from "@/types/kanban";

const card = (id: string, title: string, description = "", labels: string[] = []): KanbanCard => ({
  id,
  board_id: "b",
  column_id: "c",
  status: "todo",
  title,
  description,
  labels: labels.map((name) => ({ id: name, name })),
  due: null,
  archived_at: null,
  created_at: "",
  updated_at: "",
});

describe("cardMatches", () => {
  const nas = card("1", "Migrate Postgres to the NAS", "Dump and restore", ["infra"]);

  it("matches everything with no filter", () => {
    expect(cardMatches(nas, { text: "  ", labels: [] })).toBe(true);
  });

  it("matches every word of the text in the title or description, ignoring case", () => {
    expect(cardMatches(nas, { text: "postgres RESTORE", labels: [] })).toBe(true);
    expect(cardMatches(nas, { text: "postgres backup", labels: [] })).toBe(false);
  });

  it("matches a card with any of the chosen labels", () => {
    expect(cardMatches(nas, { text: "", labels: ["bug", "infra"] })).toBe(true);
    expect(cardMatches(nas, { text: "", labels: ["bug"] })).toBe(false);
  });

  it("needs both the text and a label when both are set", () => {
    expect(cardMatches(nas, { text: "nas", labels: ["bug"] })).toBe(false);
    expect(cardMatches(nas, { text: "nas", labels: ["infra"] })).toBe(true);
  });
});

describe("filterColumns", () => {
  const columns: KanbanColumn[] = [
    { id: "c", name: "Todo", status: "todo", position: 0, cards: [card("1", "Alpha"), card("2", "Beta")] },
  ];

  it("returns the same columns while nothing filters", () => {
    expect(filterColumns(columns, { text: "", labels: [] })).toBe(columns);
    expect(isFiltering({ text: " ", labels: [] })).toBe(false);
  });

  it("keeps the columns and only the cards that match", () => {
    const got = filterColumns(columns, { text: "bet", labels: [] });
    expect(got.map((c) => c.id)).toEqual(["c"]);
    expect(got[0].cards?.map((k) => k.title)).toEqual(["Beta"]);
  });
});

describe("boardColumns (coregateway#187)", () => {
  const under = (k: KanbanCard, parent: string): KanbanCard => ({ ...k, parent_id: parent });
  const columns: KanbanColumn[] = [
    {
      id: "c",
      name: "Todo",
      status: "todo",
      position: 0,
      cards: [
        card("top", "Internship"),
        under(card("ctp", "CTP"), "top"),
        under(card("sign", "Sign", "send to Tim"), "ctp"),
        under(card("lost", "Parent in another week"), "elsewhere"),
        card("other", "Groceries"),
      ],
    },
  ];
  const titles = (cols: KanbanColumn[]) => cols[0].cards?.map((k) => k.title);

  it("hides the cards whose parent is on the board, and only those", () => {
    expect(titles(boardColumns(columns, noFilter, false))).toEqual(["Internship", "Parent in another week", "Groceries"]);
  });

  it("shows every card when subtasks are shown", () => {
    expect(boardColumns(columns, noFilter, true)).toBe(columns);
  });

  it("shows the top card for a hidden subtask the filter matches", () => {
    expect(titles(boardColumns(columns, { text: "tim", labels: [] }, false))).toEqual(["Internship"]);
    expect(titles(boardColumns(columns, { text: "tim", labels: [] }, true))).toEqual(["Sign"]);
    expect(titles(boardColumns(columns, { text: "groc", labels: [] }, false))).toEqual(["Groceries"]);
  });
});
