import { describe, expect, it } from "vitest";
import type { KanbanBoard, KanbanCard, KanbanColumn } from "@/types/kanban";
import {
  kanbanBoardCadenceItem,
  kanbanBoardDefaultItem,
  kanbanBoardCreateItem,
  kanbanBoardDeleteItem,
  kanbanBoardTitleItem,
  kanbanCardBlockerItem,
  kanbanCardCreateItem,
  kanbanCardDeleteItem,
  kanbanCardEditItem,
  kanbanCardLabelItem,
  kanbanCardMoveItem,
  kanbanCardTransferItem,
  kanbanColumnCreateItem,
  kanbanColumnDeleteItem,
  kanbanColumnEditItem,
  kanbanColumnMoveItem,
  kanbanLabelCreateItem,
  kanbanLabelDeleteItem,
  kanbanLabelEditItem,
  kanbanWeekEditItem,
  newKanbanBoard,
  repointLabelWrites,
  withQueuedArchived,
  withQueuedBacklog,
  withQueuedBoard,
  withQueuedBoards,
  withQueuedLabels,
  withQueuedWeek,
} from "./kanban-outbox";

const now = new Date("2026-11-29T09:00:00.000Z");
const at = now.toISOString();
let seq = 0;
const build = <T>(f: (seq: number) => T) => f(seq++);

const board = newKanbanBoard("b1", "Home", now, ["c1", "c2", "c3"]);
const card = (over: Partial<KanbanCard> = {}): KanbanCard => ({
  id: "k1",
  board_id: "b1",
  column_id: "c1",
  status: "todo",
  title: "Fix the NAS",
  description: "",
  labels: [],
  due: null,
  archived_at: null,
  created_at: at,
  updated_at: at,
  ...over,
});
const style = (b: KanbanBoard) => b.columns!.map((c) => [c.id, (c.cards ?? []).map((k) => k.id)]);

describe("a board made offline", () => {
  const create = () => kanbanBoardCreateItem({ account: "u1", board, now, seq: build((s) => s) });

  it("opens with the ids its default columns were given", () => {
    const got = withQueuedBoard(undefined, [create()], "b1")!;
    expect(got.name).toBe("Home");
    expect(got.columns!.map((c) => [c.id, c.name, c.status])).toEqual([
      ["c1", "Todo", "todo"],
      ["c2", "Doing", "in_progress"],
      ["c3", "Done", "done"],
    ]);
  });

  it("lists at once, renames in place, and leaves when deleted", () => {
    const createIt = create();
    expect(withQueuedBoards(undefined, [createIt])!.map((b) => b.name)).toEqual(["Home"]);
    const title = build((s) => kanbanBoardTitleItem({ account: "u1", boardId: "b1", name: "Flat", now, seq: s }));
    expect(withQueuedBoards(undefined, [createIt, title])!.map((b) => b.name)).toEqual(["Flat"]);
    expect(withQueuedBoard(undefined, [createIt, title], "b1")!.name).toBe("Flat");
    const del = build((s) => kanbanBoardDeleteItem({ account: "u1", boardId: "b1", now, seq: s }));
    expect(withQueuedBoards(undefined, [createIt, title, del])).toEqual([]);
  });
});

describe("columns", () => {
  const base = withQueuedBoard(undefined, [kanbanBoardCreateItem({ account: "u1", board, now, seq: 0 })], "b1")!;

  it("adds, edits, moves and deletes in the cached board", () => {
    const column: KanbanColumn = { id: "c4", name: "Later", status: "todo", position: 3, cards: [] };
    const add = build((s) => kanbanColumnCreateItem({ account: "u1", boardId: "b1", column, now, seq: s }));
    expect(add.after).toEqual(["b1"]);
    let got = withQueuedBoard(base, [add], "b1")!;
    expect(got.columns!.map((c) => c.id)).toEqual(["c1", "c2", "c3", "c4"]);

    const edit = build((s) =>
      kanbanColumnEditItem({
        account: "u1",
        boardId: "b1",
        column: { ...column, name: "Later still", status: "in_progress" },
        edit: { name: "Later still", status: "in_progress" },
        now,
        seq: s,
      }),
    );
    got = withQueuedBoard(got, [edit], "b1")!;
    expect(got.columns!.find((c) => c.id === "c4")).toMatchObject({ name: "Later still", status: "in_progress" });

    const move = build((s) =>
      kanbanColumnMoveItem({ account: "u1", boardId: "b1", columnId: "c3", index: 0, now, seq: s }),
    );
    got = withQueuedBoard(got, [move], "b1")!;
    expect(got.columns!.map((c) => c.id)).toEqual(["c3", "c1", "c2", "c4"]);

    const del = build((s) =>
      kanbanColumnDeleteItem({ account: "u1", boardId: "b1", columnId: "c2", now, seq: s }),
    );
    got = withQueuedBoard(got, [del], "b1")!;
    expect(got.columns!.map((c) => c.id)).toEqual(["c3", "c1", "c4"]);

    // A refused delete (the column still holds cards) leaves it there.
    const refused = { ...del, state: "refused" as const, reason: "column is not empty", status: 409 };
    expect(withQueuedBoard(base, [refused], "b1")!.columns!.map((c) => c.id)).toEqual(["c1", "c2", "c3"]);
  });
});

describe("cards", () => {
  const boardCreate = kanbanBoardCreateItem({ account: "u1", board, now, seq: 0 });
  const base = withQueuedBoard(undefined, [boardCreate], "b1")!;

  it("waits for its column and board, then shows in its column", () => {
    const k = card();
    const add = build((s) => kanbanCardCreateItem({ account: "u1", boardId: "b1", card: k, now, seq: s }));
    expect(add.after).toEqual(["c1", "b1"]);
    const got = withQueuedBoard(base, [add], "b1")!;
    expect(style(got)).toEqual([
      ["c1", ["k1"]],
      ["c2", []],
      ["c3", []],
    ]);
  });

  it("moves to the column and slot the drop named", () => {
    const add = kanbanCardCreateItem({ account: "u1", boardId: "b1", card: card(), now, seq: 1 });
    const one = withQueuedBoard(base, [add], "b1")!;
    const move = build((s) =>
      kanbanCardMoveItem({ account: "u1", boardId: "b1", cardId: "k1", columnId: "c2", index: 0, now, seq: s }),
    );
    expect(move.after).toEqual(["k1", "c2", "b1"]);
    const got = withQueuedBoard(one, [move], "b1")!;
    expect(style(got)).toEqual([
      ["c1", []],
      ["c2", ["k1"]],
      ["c3", []],
    ]);
    expect(got.columns![1].cards![0]).toMatchObject({ column_id: "c2", status: "in_progress" });
  });

  it("keeps its place on an ordinary edit, and leaves on archive", () => {
    const add = kanbanCardCreateItem({ account: "u1", boardId: "b1", card: card(), now, seq: 1 });
    const one = withQueuedBoard(base, [add], "b1")!;
    const edited = card({ title: "Fixed the NAS" });
    const edit = build((s) =>
      kanbanCardEditItem({ account: "u1", boardId: "b1", card: edited, edit: { title: edited.title }, now, seq: s }),
    );
    let got = withQueuedBoard(one, [edit], "b1")!;
    expect(style(got)).toEqual([["c1", ["k1"]], ["c2", []], ["c3", []]]);
    expect(got.columns![0].cards![0].title).toBe("Fixed the NAS");

    const archived = card({ title: "Fixed the NAS", archived_at: at });
    const archive = build((s) =>
      kanbanCardEditItem({ account: "u1", boardId: "b1", card: archived, edit: { archived: true }, now, seq: s }),
    );
    got = withQueuedBoard(one, [archive], "b1")!;
    expect(style(got)).toEqual([["c1", []], ["c2", []], ["c3", []]]);
    expect(withQueuedArchived(undefined, [archive], "b1")).toEqual([archived]);
  });

  it("lands in the first column, marked, when its column is gone", () => {
    const add = build((s) =>
      kanbanCardCreateItem({ account: "u1", boardId: "b1", card: card({ column_id: "gone" }), now, seq: s }),
    );
    const got = withQueuedBoard(base, [add], "b1")!;
    expect(got.columns![0].cards![0]).toMatchObject({ column_id: "c1", status: "todo", column_gone: true });
  });

  it("deletes from the board", () => {
    const add = kanbanCardCreateItem({ account: "u1", boardId: "b1", card: card(), now, seq: 1 });
    const one = withQueuedBoard(base, [add], "b1")!;
    const del = build((s) => kanbanCardDeleteItem({ account: "u1", boardId: "b1", cardId: "k1", now, seq: s }));
    expect(style(withQueuedBoard(one, [del], "b1")!)).toEqual([["c1", []], ["c2", []], ["c3", []]]);
  });
});

describe("labels", () => {
  const boardCreate = kanbanBoardCreateItem({ account: "u1", board, now, seq: 0 });
  const base = withQueuedBoard(undefined, [boardCreate], "b1")!;

  it("adds, renames, applies and deletes a label on the board and its cards", () => {
    const label = { id: "l1", name: "k8s" };
    const addLabel = build((s) => kanbanLabelCreateItem({ account: "u1", boardId: "b1", label, now, seq: s }));
    let labels = withQueuedLabels(undefined, [addLabel], "b1");
    expect(labels).toEqual([label]);

    const rename = build((s) => kanbanLabelEditItem({ account: "u1", boardId: "b1", label, edit: { name: "Kubernetes" }, now, seq: s }));
    labels = withQueuedLabels(labels, [rename], "b1");
    expect(labels).toEqual([{ id: "l1", name: "Kubernetes" }]);

    const cardCreate = kanbanCardCreateItem({ account: "u1", boardId: "b1", card: card(), now, seq: 1 });
    const one = withQueuedBoard(base, [cardCreate], "b1")!;
    const apply = build((s) =>
      kanbanCardLabelItem({ account: "u1", boardId: "b1", cardId: "k1", label, on: true, now, seq: s }),
    );
    let got = withQueuedBoard(one, [apply], "b1")!;
    expect(got.columns![0].cards![0].labels).toEqual([label]);

    const del = build((s) => kanbanLabelDeleteItem({ account: "u1", boardId: "b1", labelId: "l1", now, seq: s }));
    got = withQueuedBoard(one, [apply, del], "b1")!;
    expect(got.columns![0].cards![0].labels).toEqual([]);
    expect(withQueuedLabels(labels, [del], "b1")).toEqual([]);
  });

  it("points queued label writes at the label matched by name", () => {
    const label = { id: "picked", name: "k8s" };
    const apply = kanbanCardLabelItem({
      account: "u1",
      boardId: "b1",
      cardId: "k1",
      label,
      on: true,
      now,
      seq: 3,
    });
    const del = kanbanLabelDeleteItem({ account: "u1", boardId: "b1", labelId: "picked", now, seq: 4 });
    const [pointedApply, pointedDelete] = repointLabelWrites([apply, del], "picked", "existing");
    expect(pointedApply.path).toMatch(/\/labels\/existing$/);
    expect(pointedApply.shows).toMatchObject({ label_id: "existing", label: { id: "existing" } });
    expect(pointedApply.after).toEqual(["k1", "b1"]);
    expect(pointedDelete.path).toMatch(/\/labels\/existing$/);
  });
});

describe("a label create", () => {
  it("stays with a tab, which re-points what waits on a label matched by name", () => {
    const item = kanbanLabelCreateItem({
      account: "u1",
      boardId: "b1",
      label: { id: "l1", name: "bug", color: "red" } as never,
      now: new Date("2026-11-29T00:00:00Z"),
      seq: 0,
    });
    expect(item.tab_only).toBe(true);
  });
});

describe("a waiting card edit on the board", () => {
  const served = (cards: KanbanCard[]): KanbanBoard => ({
    ...board,
    columns: board.columns!.map((c) => ({ ...c, cards: cards.filter((k) => k.column_id === c.id) })),
  });
  const edit = (k: KanbanCard, change: Record<string, unknown>) =>
    build((s) =>
      kanbanCardEditItem({ account: "u1", boardId: "b1", card: { ...k, ...change } as KanbanCard, edit: change, now, seq: s }),
    );

  it("shows only what it changed, over newer labels and edits from elsewhere", () => {
    const before = card({ title: "old", description: "old desc" });
    const waiting = edit(before, { title: "new" });
    const now = card({ title: "old", description: "newer desc", labels: [{ id: "l1", name: "bug" } as never] });
    const got = withQueuedBoard(served([now]), [waiting], "b1")!;
    const shown = got.columns!.flatMap((c) => c.cards ?? []).find((k) => k.id === now.id)!;
    expect(shown).toMatchObject({ title: "new", description: "newer desc", labels: [{ id: "l1" }] });
  });

  it("doesn't bring back a card deleted or archived elsewhere", () => {
    const gone = card({ title: "old" });
    const got = withQueuedBoard(served([]), [edit(gone, { title: "new" })], "b1")!;
    expect(got.columns!.flatMap((c) => c.cards ?? [])).toEqual([]);
  });

  it("brings a card back when the edit restores it", () => {
    const archived = card({ archived_at: at });
    const got = withQueuedBoard(served([]), [edit(archived, { archived: false })], "b1")!;
    expect(got.columns!.flatMap((c) => c.cards ?? []).map((k) => k.id)).toEqual([archived.id]);
  });
});

describe("a weekly board", () => {
  const W = "2026-11-30";
  const NEXT = "2026-12-07";
  const weekly: KanbanBoard = {
    ...board,
    cadence: "weekly",
    week: W,
    columns: board.columns!.map((c) => ({ ...c, cards: c.id === "c1" ? [card({ week: W, weeks: [W] })] : [] })),
  };

  it("switches cadence through the queue", () => {
    const item = build((s) => kanbanBoardCadenceItem({ account: "u1", boardId: "b1", cadence: "weekly", now, seq: s }));
    expect(item.body).toEqual({ cadence: "weekly", edited_at: at });
    expect(withQueuedBoard(board, [item], "b1")!.cadence).toBe("weekly");
    expect(withQueuedBoards([{ id: "b1", name: "Home", created_at: at, updated_at: at }], [item])![0].cadence).toBe("weekly");
  });

  it("moves the default board through the queue", () => {
    const boards: KanbanBoard[] = [
      { id: "b1", name: "Home", created_at: at, updated_at: at, default: true },
      { id: "b2", name: "Work", created_at: at, updated_at: at },
    ];
    const set = build((s) => kanbanBoardDefaultItem({ account: "u1", boardId: "b2", on: true, now, seq: s }));
    expect(set.body).toEqual({ default: true, edited_at: at });
    expect(withQueuedBoards(boards, [set])!.map((b) => !!b.default)).toEqual([false, true]);
    expect(withQueuedBoard({ ...board, default: true }, [set], "b1")!.default).toBe(false);

    const clear = build((s) => kanbanBoardDefaultItem({ account: "u1", boardId: "b1", on: false, now, seq: s }));
    expect(withQueuedBoards(boards, [clear])!.map((b) => !!b.default)).toEqual([false, false]);
    expect(withQueuedBoard({ ...board, default: true }, [clear], "b1")!.default).toBe(false);
  });

  it("plans a new card as it is made, and shows it only in its week", () => {
    const planned = card({ id: "k2", week: NEXT, weeks: [NEXT] });
    const create = build((s) => kanbanCardCreateItem({ account: "u1", boardId: "b1", card: planned, now, seq: s }));
    expect((create.body as { week?: string }).week).toBe(NEXT);
    expect(style(withQueuedBoard(weekly, [create], "b1")!)).toEqual([["c1", ["k1"]], ["c2", []], ["c3", []]]);
    expect(style(withQueuedBoard({ ...weekly, week: NEXT, columns: board.columns }, [create], "b1")!)).toEqual([
      ["c1", ["k2"]],
      ["c2", []],
      ["c3", []],
    ]);
  });

  it("moves a card planned to the Backlog off the week and into the Backlog, and back", () => {
    const k1 = card({ week: W, weeks: [W] });
    const out = build((s) =>
      kanbanCardEditItem({ account: "u1", boardId: "b1", card: { ...k1, week: null }, edit: { week: null }, now, seq: s }),
    );
    expect(style(withQueuedBoard(weekly, [out], "b1")!)).toEqual([["c1", []], ["c2", []], ["c3", []]]);
    expect(withQueuedBacklog([], [out], "b1")!.map((k) => k.id)).toEqual(["k1"]);

    const back = build((s) =>
      kanbanCardEditItem({ account: "u1", boardId: "b1", card: { ...k1, week: W }, edit: { week: W }, now, seq: s }),
    );
    expect(withQueuedBacklog([{ ...k1, week: null }], [back], "b1")).toEqual([]);
  });

  it("shows a backlog card planned into the week shown on that week at once", () => {
    const idea = card({ id: "k4", week: W, weeks: [W] });
    const plan = build((s) => kanbanCardEditItem({ account: "u1", boardId: "b1", card: idea, edit: { week: W }, now, seq: s }));
    expect(style(withQueuedBoard(weekly, [plan], "b1")!)[0]).toEqual(["c1", ["k1", "k4"]]);
    const later = build((s) =>
      kanbanCardEditItem({ account: "u1", boardId: "b1", card: { ...idea, week: NEXT }, edit: { week: NEXT }, now, seq: s }),
    );
    expect(style(withQueuedBoard(weekly, [later], "b1")!)[0]).toEqual(["c1", ["k1"]]);
  });

  it("puts a card made into the Backlog there, and not on the week", () => {
    const idea = card({ id: "k3", week: null });
    const create = build((s) => kanbanCardCreateItem({ account: "u1", boardId: "b1", card: idea, now, seq: s }));
    expect((create.body as { week?: string | null }).week).toBeNull();
    expect(withQueuedBacklog([], [create], "b1")!.map((k) => k.id)).toEqual(["k3"]);
    expect(style(withQueuedBoard(weekly, [create], "b1")!)[0]).toEqual(["c1", ["k1"]]);
  });
});

describe("a week's goal and retro note", () => {
  const W = "2026-11-30";

  it("queue as a PATCH of the week, with the device's time", () => {
    const item = build((s) => kanbanWeekEditItem({ account: "u1", boardId: "b1", week: W, edit: { goal: "Ship v1" }, now, seq: s }));
    expect(item.method).toBe("PATCH");
    expect(item.path).toBe(`/api/coreban/boards/b1/weeks/${W}`);
    expect(item.body).toEqual({ goal: "Ship v1", edited_at: at });
    expect(item.after).toEqual(["b1"]);
  });

  it("show at once on the week they are for, latest last, blank clearing", () => {
    const goal = build((s) => kanbanWeekEditItem({ account: "u1", boardId: "b1", week: W, edit: { goal: " Ship v1 " }, now, seq: s }));
    const retro = build((s) => kanbanWeekEditItem({ account: "u1", boardId: "b1", week: W, edit: { retro: "Went well." }, now, seq: s }));
    const clear = build((s) => kanbanWeekEditItem({ account: "u1", boardId: "b1", week: W, edit: { goal: "  " }, now, seq: s }));
    const other = build((s) => kanbanWeekEditItem({ account: "u1", boardId: "b1", week: "2026-12-07", edit: { goal: "Later" }, now, seq: s }));
    expect(withQueuedWeek(undefined, [goal, retro, other], "b1", W)).toEqual({ week: W, goal: "Ship v1", retro: "Went well." });
    expect(withQueuedWeek({ week: W, goal: "old", retro: null }, [clear], "b1", W)).toEqual({ week: W, goal: null, retro: null });
    expect(withQueuedWeek(undefined, [], "b1", W)).toBeUndefined();
  });
});

describe("subtasks (coreban#72)", () => {
  const parent = card({ id: "p1", title: "Internship documents" });
  const base: KanbanBoard = {
    ...board,
    columns: board.columns!.map((c) => (c.id === "c1" ? { ...c, cards: [parent] } : c)),
  };
  const subtasksOf = (b: KanbanBoard, id: string) =>
    (b.columns!.flatMap((c) => c.cards ?? []).find((k) => k.id === id)?.subtasks ?? []).map((s) => [s.title, s.status]);

  it("joins its parent when made, and shows where it stands as it moves", () => {
    const sub = card({ id: "s1", title: "CTP", parent_id: "p1", parent: { id: "p1", title: parent.title } });
    const create = build((s) => kanbanCardCreateItem({ account: "u1", boardId: "b1", card: sub, now, seq: s }));
    expect(create.after).toContain("p1");
    expect((create.body as { parent_id?: string }).parent_id).toBe("p1");
    expect(subtasksOf(withQueuedBoard(base, [create], "b1")!, "p1")).toEqual([["CTP", "todo"]]);

    const move = build((s) =>
      kanbanCardMoveItem({ account: "u1", boardId: "b1", cardId: "s1", columnId: "c3", index: 0, now, seq: s }),
    );
    expect(subtasksOf(withQueuedBoard(base, [create, move], "b1")!, "p1")).toEqual([["CTP", "done"]]);
  });

  it("leaves its parent when unlinked, and joins another when linked", () => {
    const other = card({ id: "k2", title: "MOA" });
    const withSub: KanbanBoard = {
      ...base,
      columns: base.columns!.map((c) =>
        c.id === "c1"
          ? {
              ...c,
              cards: [
                { ...parent, subtasks: [{ id: "k2", title: "MOA", status: "todo", column_id: "c1" }] },
                { ...other, parent_id: "p1", parent: { id: "p1", title: parent.title } },
              ],
            }
          : c,
      ),
    };
    const unlink = build((s) =>
      kanbanCardEditItem({ account: "u1", boardId: "b1", card: other, edit: { parent_id: null }, now, seq: s }),
    );
    const got = withQueuedBoard(withSub, [unlink], "b1")!;
    expect(subtasksOf(got, "p1")).toEqual([]);
    expect(got.columns![0].cards!.find((k) => k.id === "k2")!.parent_id).toBeNull();

    const relink = build((s) =>
      kanbanCardEditItem({ account: "u1", boardId: "b1", card: other, edit: { parent_id: "p1" }, now, seq: s }),
    );
    expect(relink.after).toContain("p1");
    const back = withQueuedBoard(withSub, [unlink, relink], "b1")!;
    expect(subtasksOf(back, "p1")).toEqual([["MOA", "todo"]]);
    expect(back.columns![0].cards!.find((k) => k.id === "k2")!.parent?.title).toBe("Internship documents");
  });

  it("moves a nested subtask, with its own, from one parent to another (coreban#73)", () => {
    const other = card({ id: "o1", title: "Other" });
    const nested: KanbanBoard = {
      ...base,
      columns: base.columns!.map((c) =>
        c.id === "c1"
          ? {
              ...c,
              cards: [
                {
                  ...parent,
                  subtasks: [
                    {
                      id: "ctp",
                      title: "CTP",
                      status: "todo",
                      column_id: "c1",
                      subtasks: [{ id: "sign", title: "Sign", status: "done", column_id: "c3" }],
                    },
                  ],
                },
                other,
              ],
            }
          : c,
      ),
    };
    const ctp = card({ id: "ctp", title: "CTP", parent_id: "p1" });
    const move = build((s) =>
      kanbanCardEditItem({ account: "u1", boardId: "b1", card: ctp, edit: { parent_id: "o1" }, now, seq: s }),
    );
    const got = withQueuedBoard(nested, [move], "b1")!;
    expect(subtasksOf(got, "p1")).toEqual([]);
    const moved = got.columns![0].cards!.find((k) => k.id === "o1")!.subtasks!;
    expect(moved.map((s) => s.title)).toEqual(["CTP"]);
    expect(moved[0].subtasks!.map((s) => s.title)).toEqual(["Sign"]);
  });
});

describe("a card moved to another board (coreban#74)", () => {
  it("leaves this board with its subtasks, and leaves its parent's list", () => {
    const top = card({ id: "top", title: "Top", subtasks: [{ id: "k1", title: "Fix the NAS", status: "todo", column_id: "c1" }] });
    const moving = card({ id: "k1", parent_id: "top", subtasks: [{ id: "k2", title: "Disks", status: "todo", column_id: "c1" }] });
    const under = card({ id: "k2", title: "Disks", parent_id: "k1" });
    const other = card({ id: "k3", title: "Other" });
    const base: KanbanBoard = {
      ...board,
      columns: board.columns!.map((c) => (c.id === "c1" ? { ...c, cards: [top, moving, under, other] } : c)),
    };
    const item = build((s) =>
      kanbanCardTransferItem({ account: "u1", boardId: "b1", card: moving, target: "b2", now, seq: s }),
    );
    expect(item.after).toEqual(["k1", "b1", "b2"]);
    expect(item.body).toMatchObject({ board_id: "b2" });
    const got = withQueuedBoard(base, [item], "b1")!;
    expect(got.columns![0].cards!.map((k) => k.id)).toEqual(["top", "k3"]);
    expect(got.columns![0].cards![0].subtasks).toEqual([]);
  });
});

describe("a block between two cards made offline", () => {
  const two: KanbanBoard = {
    ...board,
    columns: board.columns!.map((c, i) =>
      i === 0 ? { ...c, cards: [card({ blocked_by: [], blocks: [] }), card({ id: "k2", title: "Buy disks", blocked_by: [], blocks: [] })] } : c,
    ),
  };
  const link = (on: boolean) =>
    kanbanCardBlockerItem({ account: "u1", boardId: "b1", cardId: "k1", blocker: card({ id: "k2", title: "Buy disks" }), on, now, seq: build((s) => s) });
  const cards = (b: KanbanBoard | undefined) => b!.columns!.flatMap((c) => c.cards ?? []);

  it("shows at both ends, following the blocker's queued move, and comes off again", () => {
    const done = kanbanCardMoveItem({ account: "u1", boardId: "b1", cardId: "k2", columnId: "c3", index: 0, now, seq: build((s) => s) });
    const [k1, k2] = cards(withQueuedBoard(two, [link(true), done], "b1"));
    expect(k1.blocked_by).toEqual([{ id: "k2", title: "Buy disks", status: "done", archived: false }]);
    expect(k2.blocks?.map((b) => b.id)).toEqual(["k1"]);
    const after = cards(withQueuedBoard(two, [link(true), link(false)], "b1"));
    expect(after.every((k) => !k.blocked_by?.length && !k.blocks?.length)).toBe(true);
  });

  it("waits for both cards to be sent", () => {
    expect(link(true)).toMatchObject({ method: "PUT", path: "/api/coreban/boards/b1/cards/k1/blockers/k2", after: ["k1", "k2", "b1"] });
  });
});
