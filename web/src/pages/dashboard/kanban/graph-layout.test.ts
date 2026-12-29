import { describe, expect, it } from "vitest";
import type { KanbanCard } from "@/types/kanban";
import { chainOf, layoutGraph, linkedCards, NODE_HEIGHT } from "./graph-layout";

const card = (id: string, date: string | null, blockedBy: string[] = [], status = "todo") =>
  ({
    id,
    status,
    due: date ? { date } : null,
    archived_at: null,
    blocked_by: blockedBy.map((b) => ({ id: b, title: b, status: "todo", archived: false })),
  }) as unknown as KanbanCard;

const today = "2026-12-29";

describe("layoutGraph", () => {
  const cards = [
    card("ship", "2027-01-02", ["test", "docs"]),
    card("docs", "2027-01-05"),
    card("test", "2026-12-30", ["build"]),
    card("build", "2026-12-30"),
    card("idea", null),
  ];

  for (const width of [340, 1200]) {
    it(`keeps every box apart and inside ${width}px`, () => {
      const g = layoutGraph(cards, today, width);
      expect(g.nodes).toHaveLength(cards.length);
      for (const n of g.nodes) {
        expect(n.x).toBeGreaterThanOrEqual(0);
        expect(n.x + g.nodeWidth).toBeLessThanOrEqual(width);
        expect(n.y + NODE_HEIGHT).toBeLessThanOrEqual(g.height);
        for (const o of g.nodes) {
          if (o === n) continue;
          const apart = Math.abs(o.x - n.x) >= g.nodeWidth || Math.abs(o.y - n.y) >= NODE_HEIGHT;
          expect(apart).toBe(true);
        }
      }
    });
  }

  it("divides rows by date, earliest first, and puts a card under one it waits for on the same day", () => {
    const g = layoutGraph(cards, today, 1200);
    expect(g.rows.map((r) => r.name)).toEqual(["Tomorrow", "Sat 2 Jan", "Later in January", "No date"]);
    const y = (id: string) => g.nodes.find((n) => n.card.id === id)!.y;
    expect(y("test")).toBeGreaterThan(y("build"));
  });

  it("marks only a card due before its open blocker", () => {
    const g = layoutGraph(cards, today, 1200);
    expect(g.edges.filter((e) => e.conflict).map((e) => e.key)).toEqual(["docs>ship"]);
    const done = layoutGraph([card("ship", "2027-01-02", ["docs"]), card("docs", "2027-01-05", [], "done")], today, 1200);
    expect(done.edges[0]).toMatchObject({ conflict: false, settled: true });
  });

  it("follows a chain both ways but not across to a sibling", () => {
    const g = layoutGraph(cards, today, 1200);
    expect([...chainOf("test", g.edges)].sort()).toEqual(["build", "ship", "test"]);
  });

  it("leaves out cards with no link on the board", () => {
    expect(linkedCards([...cards, card("away", null, ["gone"])]).map((k) => k.id)).toEqual(["ship", "docs", "test", "build"]);
  });

  it("gives each arrow its own place on a card and its own way round", () => {
    // Two cards that each wait for the same two, far down the page.
    const far = [
      card("a", "2026-12-29"),
      card("b", "2026-12-30"),
      card("mid", "2026-12-31", ["b"]),
      card("x", "2027-01-02", ["a", "b"]),
      card("y", "2027-01-03", ["a", "b"]),
    ];
    for (const width of [340, 1200]) {
      const { edges } = layoutGraph(far, today, width);
      const numbers = edges.map((e) => e.path.match(/-?[\d.]+/g)!.map(Number));
      const starts = numbers.map((n) => `${n[0]} ${n[1]}`);
      const ends = numbers.map((n) => n.slice(-2).join(" "));
      expect(new Set(starts).size).toBe(edges.length);
      expect(new Set(ends).size).toBe(edges.length);
    }
  });
});
