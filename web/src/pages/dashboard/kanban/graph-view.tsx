import { memo, useEffect, useMemo, useRef, useState } from "react";
import { Waypoints } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { KanbanCard } from "@/types/kanban";
import { cardLabel, openBlockers, waitsFor, type DueLabel } from "./board-logic";
import { chainOf, datesBeside, layoutGraph, linkedCards, NODE_HEIGHT } from "./graph-layout";
import { BlockedIcon, LabelDot, StatusIcon } from "./kanban-ui";

// BoardGraph is a board's Graph view (coregateway#297): its cards in rows by
// date, an arrow from each to the ones that wait for it. Pointing at a card,
// or focusing it, lights up everything up and down its arrows. With a mouse
// a card's dot drags to another to make that one wait; a phone links cards
// in the card itself.
// Memoised: a tap that opens a card changes the page, not this.
export const BoardGraph = memo(function BoardGraph({
  cards: every,
  all,
  onShowAll,
  loading,
  today,
  dueLabel,
  onOpenCard,
  onLink,
}: {
  cards: KanbanCard[];
  // Cards with no link too.
  all: boolean;
  onShowAll: () => void;
  loading?: boolean;
  today: string;
  dueLabel: (card: KanbanCard) => DueLabel | null;
  onOpenCard: (id: string) => void;
  // Makes card wait for blocker. Absent where coreban can't yet.
  onLink?: (card: KanbanCard, blocker: KanbanCard) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const seen = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  const cards = useMemo(() => (all ? every : linkedCards(every)), [every, all]);
  const graph = useMemo(() => (width ? layoutGraph(cards, today, width) : null), [cards, today, width]);
  const [pointed, setPointed] = useState<string | null>(null);
  const lit = useMemo(
    () => (pointed && graph?.edges.some((e) => e.from === pointed || e.to === pointed) ? chainOf(pointed, graph.edges) : null),
    [pointed, graph],
  );

  // A link being drawn: from the blocker, to the pointer or the card under it.
  const [draw, setDraw] = useState<{ from: string; x: number; y: number; over: string | null } | null>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const drawTo = (from: string, e: React.PointerEvent) => {
    const at = canvas.current!.getBoundingClientRect();
    const id = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-node]")?.dataset.node ?? null;
    // Not itself, one it waits for already, or one linked already.
    const ok = id && id !== from && !waitsFor(from, id, every) && !every.find((k) => k.id === id)?.blocked_by?.some((b) => b.id === from);
    setDraw({ from, x: e.clientX - at.left, y: e.clientY - at.top, over: ok ? id : null });
  };
  const conflicts = graph?.edges.filter((e) => e.conflict).length ?? 0;
  const beside = datesBeside(width);
  const source = draw && graph?.nodes.find((n) => n.card.id === draw.from);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overflow-x-clip px-3 pb-8 pt-2 md:px-6">
      <div ref={box}>
        {loading && cards.length === 0 ? (
          <div aria-busy="true" className="grid grid-cols-2 gap-x-5 gap-y-9 pt-9 md:max-w-xl">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="animate-pulse rounded-lg bg-muted/40" style={{ height: NODE_HEIGHT }} />
            ))}
          </div>
        ) : cards.length === 0 ? (
          <div className="mx-auto mt-16 grid max-w-xs justify-items-center gap-3 text-center">
            <Waypoints className="h-6 w-6 text-muted-foreground" aria-hidden />
            <p className="text-sm leading-relaxed text-muted-foreground">
              {every.length === 0
                ? "No cards yet."
                : "No card waits for another yet. Open a card and pick its dependencies, or show every card and drag from one's dot to another."}
            </p>
            {every.length > 0 && (
              <Button variant="outline" className="min-h-11 md:min-h-8" onClick={onShowAll}>
                Show every card
              </Button>
            )}
          </div>
        ) : (
          graph && (
            <>
              {conflicts > 0 && (
                <p className="flex items-center gap-1.5 pb-1 text-xs text-destructive">
                  <BlockedIcon />
                  {conflicts === 1 ? "1 card is due before the one it waits for" : `${conflicts} cards are due before one they wait for`}
                </p>
              )}
              <div ref={canvas} className="relative" style={{ height: graph.height }}>
                {/* A heading stands on the lines: one passes behind it. */}
                {graph.rows.map((r) => (
                  <section
                    key={r.key}
                    aria-label={r.name}
                    className="absolute inset-x-0 border-t border-border"
                    style={{ top: r.y, height: r.height }}
                  >
                    <h2
                      className={cn(
                        "relative z-[1] flex w-fit items-baseline gap-2 bg-background text-[13px] font-medium",
                        beside ? "mt-4 max-w-36" : "ml-3 mt-1.5 pr-2",
                        r.key === "overdue" && "text-destructive",
                        r.key === "today" && "text-[var(--chart-4)]",
                        (r.key === "none" || r.key === "earlier") && "text-muted-foreground",
                      )}
                    >
                      {r.name}
                      <span className="font-mono text-xs font-normal tabular-nums text-muted-foreground">{r.count}</span>
                    </h2>
                  </section>
                ))}
                <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden>
                  <defs>
                    {(["line", "lit", "conflict"] as const).map((k) => (
                      <marker key={k} id={`graph-${k}`} viewBox="0 0 8 8" refX="4" refY="4" markerWidth="7" markerHeight="7" orient="auto">
                        <path d="M1 1 7 4 1 7Z" fill={tone[k]} />
                      </marker>
                    ))}
                  </defs>
                  {graph.edges.map((e) => {
                    const on = !!lit && lit.has(e.from) && lit.has(e.to);
                    const k = e.conflict ? "conflict" : on ? "lit" : "line";
                    return (
                      <path
                        key={e.key}
                        d={e.path}
                        fill="none"
                        stroke={tone[k]}
                        strokeWidth={on ? 2 : 1.5}
                        strokeDasharray={e.settled ? "3 4" : undefined}
                        markerEnd={`url(#graph-${k})`}
                        className="transition-opacity"
                        opacity={lit && !on ? 0.15 : 1}
                      />
                    );
                  })}
                  {draw && source && (
                    <path
                      d={`M${source.x + graph.nodeWidth / 2} ${source.y + NODE_HEIGHT}L${draw.x} ${draw.y}`}
                      stroke={tone.lit}
                      strokeWidth={2}
                      strokeDasharray="4 4"
                    />
                  )}
                </svg>
                <ul>
                  {graph.nodes.map(({ card, x, y }) => {
                    const due = dueLabel(card);
                    const blocked = openBlockers(card).length > 0;
                    const holds = (card.blocks ?? []).filter((b) => b.status !== "done" && !b.archived);
                    return (
                      <li
                        key={card.id}
                        data-node={card.id}
                        className={cn("group absolute transition-opacity", lit && !lit.has(card.id) && "opacity-30")}
                        style={{ left: x, top: y, width: graph.nodeWidth, height: NODE_HEIGHT }}
                        onPointerEnter={(e) => e.pointerType === "mouse" && !draw && setPointed(card.id)}
                        onPointerLeave={() => setPointed(null)}
                      >
                        <button
                          type="button"
                          onClick={() => onOpenCard(card.id)}
                          onFocus={(e) => e.currentTarget.matches(":focus-visible") && setPointed(card.id)}
                          onBlur={() => setPointed(null)}
                          aria-label={`${cardLabel(card, due, 0)}${holds.length ? `, blocks ${holds.map((b) => b.title).join(", ")}` : ""}`}
                          className={cn(
                            // Off screen the browser leaves it out, so opening a
                            // sheet doesn't restyle every card.
                            "[content-visibility:auto] flex h-full w-full flex-col justify-center gap-0.5 rounded-lg border border-border bg-popover px-2.5 text-left hover:border-foreground/25 active:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                            card.status === "done" && "bg-background",
                            draw?.over === card.id && "border-primary ring-2 ring-primary",
                          )}
                        >
                          <span className="flex min-w-0 items-start gap-2">
                            <StatusIcon status={card.status} className="mt-px" />
                            <span className={cn("line-clamp-2 break-words text-[13px] leading-[1.25]", card.status === "done" && "text-muted-foreground")}>{card.title}</span>
                          </span>
                          <span className="flex h-4 min-w-0 items-center gap-2 pl-[22px] text-[11px] text-muted-foreground" aria-hidden>
                            {blocked && <BlockedIcon className="h-3 w-3 shrink-0 text-destructive" />}
                            {due && <span className={cn("truncate tabular-nums", due.overdue && "text-destructive")}>{due.short ?? due.text}</span>}
                            {card.labels.slice(0, 3).map((l) => (
                              <LabelDot key={l.id} label={l} className="h-1.5 w-1.5" />
                            ))}
                          </span>
                        </button>
                        {onLink && (
                          // Its keyboard and touch path is the card's own
                          // Dependencies property.
                          <span
                            aria-hidden
                            title="Drag to a card that waits for this one"
                            className="absolute -bottom-2 left-1/2 z-10 hidden h-4 w-4 -translate-x-1/2 cursor-crosshair touch-none place-items-center opacity-0 transition-opacity group-hover:opacity-100 pointer-fine:grid"
                            onPointerDown={(e) => {
                              e.preventDefault();
                              e.currentTarget.setPointerCapture(e.pointerId);
                              setPointed(null);
                              drawTo(card.id, e);
                            }}
                            onPointerMove={(e) => draw && drawTo(card.id, e)}
                            onPointerUp={() => {
                              const to = draw?.over && every.find((k) => k.id === draw.over);
                              setDraw(null);
                              if (to) onLink(to, card);
                            }}
                            onPointerCancel={() => setDraw(null)}
                          >
                            <span className="h-2.5 w-2.5 rounded-full border-2 border-popover bg-primary" />
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </>
          )
        )}
      </div>
    </div>
  );
});

const tone = {
  line: "color-mix(in srgb, var(--muted-foreground) 55%, var(--background))",
  lit: "var(--primary)",
  conflict: "var(--destructive)",
};
