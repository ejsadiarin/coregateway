import { dateGroups, dueDay } from "@/lib/date-groups";
import type { KanbanCard } from "@/types/kanban";

// The Graph view's layout (coregateway#297): cards in rows divided by date,
// earliest at the top, each a box in one of a few lanes, with an arrow from
// each card to the ones that wait for it. Inside one date a card sits under
// the cards it waits for, so arrows run down; one that runs up is a card due
// before its blocker.

export interface GraphNode {
  card: KanbanCard;
  x: number;
  y: number;
}

export interface GraphEdge {
  key: string;
  from: string;
  to: string;
  path: string;
  // conflict: the blocker is still open and due after the card waiting for
  // it. settled: the blocker is done or archived.
  conflict: boolean;
  settled: boolean;
}

export interface GraphRow {
  key: string;
  name: string;
  count: number;
  y: number;
  height: number;
}

export interface Graph {
  rows: GraphRow[];
  nodes: GraphNode[];
  edges: GraphEdge[];
  nodeWidth: number;
  height: number;
}

export const NODE_HEIGHT = 72;
const GAP_X = 20;
const GAP_Y = 36;
// Room at the sides for arrows that go round the outer lanes.
const SIDE = 12;
// Wide enough, the dates stand in a column of their own on the left; else
// each heads its row.
const DATE_COLUMN = 156;
const DATE_HEADING = 36;
const ROW_PAD = 16;

export const datesBeside = (width: number) => width >= 720;

// linkedCards are the cards with a block between them, at both ends.
export function linkedCards(cards: KanbanCard[]): KanbanCard[] {
  const here = new Set(cards.map((k) => k.id));
  const linked = new Set<string>();
  for (const k of cards) {
    for (const b of k.blocked_by ?? []) {
      if (!here.has(b.id)) continue;
      linked.add(k.id);
      linked.add(b.id);
    }
  }
  return cards.filter((k) => linked.has(k.id));
}

// chainOf is every card up and down the arrows from id, itself included.
export function chainOf(id: string, edges: Pick<GraphEdge, "from" | "to">[]): Set<string> {
  const out = new Set([id]);
  const walk = (at: string, next: (e: Pick<GraphEdge, "from" | "to">) => [string, string]) => {
    for (const e of edges) {
      const [near, far] = next(e);
      if (near === at && !out.has(far)) {
        out.add(far);
        walk(far, next);
      }
    }
  };
  walk(id, (e) => [e.from, e.to]);
  walk(id, (e) => [e.to, e.from]);
  return out;
}

export function layoutGraph(cards: KanbanCard[], today: string, width: number): Graph {
  const beside = datesBeside(width);
  const left = (beside ? DATE_COLUMN : 0) + SIDE;
  const room = Math.max(200, width - left - SIDE);
  const lanes = Math.max(2, Math.min(6, Math.floor((room + GAP_X) / (210 + GAP_X))));
  const nodeWidth = Math.min(300, Math.floor((room - GAP_X * (lanes - 1)) / lanes));
  const laneX = (lane: number) => left + lane * (nodeWidth + GAP_X);

  const byId = new Map(cards.map((k) => [k.id, k]));
  const blockers = (k: KanbanCard) => (k.blocked_by ?? []).filter((b) => byId.has(b.id));

  // What is done and past comes first here: time runs down the page.
  const groups = dateGroups(cards, today);
  groups.sort((a, b) => Number(b.key === "earlier") - Number(a.key === "earlier"));

  // Cards joined by arrows, however far, are one chain; each chain starts in
  // a lane of its own while there are lanes.
  const nextTo = new Map<string, string[]>(cards.map((k) => [k.id, []]));
  for (const k of cards) {
    for (const b of blockers(k)) {
      nextTo.get(k.id)!.push(b.id);
      nextTo.get(b.id)!.push(k.id);
    }
  }
  const chainLane = new Map<string, number>();
  let chains = 0;
  for (const g of groups) {
    for (const { id } of g.cards) {
      if (chainLane.has(id) || nextTo.get(id)!.length === 0) continue;
      const lane = chains++ % lanes;
      const walk = [id];
      while (walk.length) {
        const at = walk.pop()!;
        if (chainLane.has(at)) continue;
        chainLane.set(at, lane);
        walk.push(...nextTo.get(at)!);
      }
    }
  }

  const place = new Map<string, { lane: number; line: number; y: number }>();
  const rows: GraphRow[] = [];
  let y = 0;
  let line = 0;
  for (const g of groups) {
    const top = y;
    y += beside ? ROW_PAD : DATE_HEADING;
    // How many of the group's own cards a card has to sit under.
    const inside = new Set(g.cards.map((k) => k.id));
    const depths = new Map<string, number>();
    const depthOf = (k: KanbanCard): number => {
      const known = depths.get(k.id);
      if (known !== undefined) return known;
      depths.set(k.id, 0);
      const d = Math.max(-1, ...blockers(k).filter((b) => inside.has(b.id)).map((b) => depthOf(byId.get(b.id)!))) + 1;
      depths.set(k.id, d);
      return d;
    };
    const levels: KanbanCard[][] = [];
    for (const k of g.cards) (levels[depthOf(k)] ??= []).push(k);
    for (const level of levels) {
      // Under the cards it is linked to where there is room; one with no
      // links takes what is left.
      const wanted = level.map((k) => {
        const above = nextTo.get(k.id)!.map((id) => place.get(id)?.lane).filter((l) => l !== undefined);
        return { k, lane: above.length ? above.reduce((a, b) => a + b, 0) / above.length : (chainLane.get(k.id) ?? null) };
      });
      const ordered = [...wanted.filter((w) => w.lane !== null), ...wanted.filter((w) => w.lane === null)];
      for (let i = 0; i < ordered.length; i += lanes) {
        const free = Array.from({ length: lanes }, (_, l) => l);
        for (const { k, lane } of ordered.slice(i, i + lanes)) {
          const at = lane === null ? free[0] : free.reduce((a, b) => (Math.abs(b - lane) < Math.abs(a - lane) ? b : a));
          free.splice(free.indexOf(at), 1);
          place.set(k.id, { lane: at, line, y });
        }
        line++;
        y += NODE_HEIGHT + GAP_Y;
      }
    }
    y += beside ? ROW_PAD - GAP_Y + 8 : 0;
    rows.push({ key: g.key, name: g.name, count: g.cards.length, y: top, height: y - top });
  }

  const nodes = cards.map((card) => {
    const p = place.get(card.id)!;
    return { card, x: laneX(p.lane), y: p.y };
  });

  // An arrow to the next line is a curve; a longer one goes round the cards
  // between, down the space (gutter) beside the lane it goes to.
  const links = cards.flatMap((k) =>
    blockers(k).map((b) => {
      const from = place.get(b.id)!;
      const to = place.get(k.id)!;
      const direct = Math.abs(to.line - from.line) <= 1;
      const right = from.lane > to.lane || (from.lane === to.lane && to.lane < lanes - 1);
      return { k, b: byId.get(b.id)!, from, to, down: to.line > from.line, gutter: direct ? null : to.lane + (right ? 1 : 0) };
    }),
  );
  type Link = (typeof links)[number];
  const gutterX = (g: number) => (g === 0 ? left - SIDE / 2 : laneX(g) - GAP_X / 2);

  // Arrows on one side of a card each have a place of their own on it, in
  // the order of where they go, so they can be told apart.
  const sides = new Map<string, { l: Link; toward: number }[]>();
  const onSide = (key: string, l: Link, toward: number) => sides.set(key, [...(sides.get(key) ?? []), { l, toward }]);
  for (const l of links) {
    onSide(`${l.b.id}|${l.down ? "under" : "over"}`, l, l.gutter === null ? laneX(l.to.lane) : gutterX(l.gutter));
    onSide(`${l.k.id}|${l.down ? "over" : "under"}`, l, l.gutter === null ? laneX(l.from.lane) : gutterX(l.gutter));
  }
  const portX = (id: string, side: "under" | "over", l: Link, lane: number) => {
    const all = sides.get(`${id}|${side}`)!;
    const sorted = [...all].sort((p, q) => p.toward - q.toward);
    const step = Math.min(22, (nodeWidth - 40) / Math.max(1, all.length - 1));
    return laneX(lane) + nodeWidth / 2 + (sorted.findIndex((s) => s.l === l) - (all.length - 1) / 2) * step;
  };

  // track is the first of a space's parallel lines free from a to b.
  const taken = new Map<string, [number, number][][]>();
  const track = (space: string, a: number, b: number) => {
    const lines = taken.get(space) ?? [];
    taken.set(space, lines);
    const [lo, hi] = [Math.min(a, b) - 6, Math.max(a, b) + 6];
    let t = lines.findIndex((line) => line.every(([p, q]) => q < lo || p > hi));
    if (t < 0) t = lines.push([]) - 1;
    lines[t].push([lo, hi]);
    return t;
  };

  const edges: GraphEdge[] = links.map((l) => {
    const settled = l.b.status === "done" || !!l.b.archived_at;
    return {
      key: `${l.b.id}>${l.k.id}`,
      from: l.b.id,
      to: l.k.id,
      settled,
      conflict: !settled && l.k.status !== "done" && !!l.k.due && !!l.b.due && dueDay(l.b.due) > dueDay(l.k.due),
      path: route(l),
    };
  });
  return { rows, nodes, edges, nodeWidth, height: y };

  function route(l: Link): string {
    const { from, to, down, gutter } = l;
    const dir = down ? 1 : -1;
    const sx = portX(l.b.id, down ? "under" : "over", l, from.lane);
    const tx = portX(l.k.id, down ? "over" : "under", l, to.lane);
    const sy = down ? from.y + NODE_HEIGHT : from.y;
    // Short of the card, for the arrowhead.
    const ty = down ? to.y - 5 : to.y + NODE_HEIGHT + 5;
    if (gutter === null) {
      const mid = (sy + ty) / 2;
      return `M${sx} ${sy}C${sx} ${mid} ${tx} ${mid} ${tx} ${ty}`;
    }
    const spread = gutter === 0 ? [0, -3, 3] : [0, -4, 4, -7, 7];
    const gx = gutterX(gutter) + spread[track(`gutter ${gutter}`, sy, ty) % spread.length];
    const across = (at: { line: number }, side: "under" | "over", x: number) => (track(`${side} ${at.line}`, x, gx) % 3) * 4;
    const out = sy + dir * (7 + across(from, down ? "under" : "over", sx));
    const back = ty - dir * (7 + across(to, down ? "over" : "under", tx));
    return rounded([
      [sx, sy],
      [sx, out],
      [gx, out],
      [gx, back],
      [tx, back],
      [tx, ty],
    ]);
  }
}

// rounded is a path along right-angled points, its corners eased.
function rounded(points: [number, number][]): string {
  let d = `M${points[0][0]} ${points[0][1]}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [px, py] = points[i - 1];
    const [x, y] = points[i];
    const [nx, ny] = points[i + 1];
    const r = Math.min(8, Math.hypot(x - px, y - py) / 2, Math.hypot(nx - x, ny - y) / 2);
    const toward = (ax: number, ay: number) => {
      const len = Math.hypot(ax - x, ay - y) || 1;
      return `${x + ((ax - x) / len) * r} ${y + ((ay - y) / len) * r}`;
    };
    d += `L${toward(px, py)}Q${x} ${y} ${toward(nx, ny)}`;
  }
  const [ex, ey] = points[points.length - 1];
  return `${d}L${ex} ${ey}`;
}
