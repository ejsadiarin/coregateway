// PROTOTYPE (UI audit, 2026-12). Throwaway: three structurally different
// takes on the board, on the real board route behind ?variant=A|B|C, with
// the board's real cards. Read-only against coreban: every move here is
// local state, so nothing is saved.
//   A  Refined board: calmer cards, WIP + overdue in headers, collapsible
//      Done, keyboard focus (j/k/h/l), Space peek, x multi-select + bulk
//      bar, undo toast, cards fly between columns; phone = snap pages.
//   B  Horizons: rows by when (Overdue, Today, This week, Later, No date),
//      columns by status: "what do I do now" first.
//   C  Split: dense list + a persistent detail pane (no modal); j/k
//      changes the pane instantly; phone pushes the detail in.
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import {
  AlignLeft,
  ArrowLeft,
  CalendarDays,
  ChevronRight,
  Clock3,
  CornerDownRight,
  Eye,
  ListChecks,
  MoreHorizontal,
  Plus,
  Undo2,
  X,
} from "lucide-react";

import { fetchKanbanBoard } from "@/lib/kanban";
import { cn } from "@/lib/utils";
import { PrototypeSwitcher, ProtoNote } from "@/components/prototype-switcher";
import { usePageTitle } from "@/components/layout/page-title";
import type { KanbanCard, KanbanColumn, KanbanStatus } from "@/types/kanban";
import { StatusIcon } from "../kanban-ui";
import { labelColor } from "../board-logic";

export const BOARD_VARIANTS = [
  { key: "A", name: "Refined board" },
  { key: "B", name: "Horizons" },
  { key: "C", name: "Split list + detail" },
];

// ---- shared, tiny ---------------------------------------------------------

const today = new Date().toLocaleDateString("en-CA");
const dueDay = (c: KanbanCard) => (c.due ? ("date" in c.due ? c.due.date : c.due.at.slice(0, 10)) : null);
const dueTime = (c: KanbanCard) => (c.due && "at" in c.due ? new Date(c.due.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : null);
const isOverdue = (c: KanbanCard) => c.status !== "done" && !!dueDay(c) && dueDay(c)! < today;
const isToday = (c: KanbanCard) => dueDay(c) === today;
const fmtDay = (d: string) => {
  const diff = Math.round((Date.parse(d) - Date.parse(today)) / 864e5);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  if (diff > 1 && diff < 7) return new Date(d + "T12:00").toLocaleDateString([], { weekday: "short" });
  return new Date(d + "T12:00").toLocaleDateString([], { month: "short", day: "numeric" });
};
// Aging: days since the card last changed. The seeded cards are minutes
// old, so the prototype fakes a stable 0-9 for In progress to show the mark.
const ageDays = (c: KanbanCard) => {
  const real = Math.floor((Date.now() - Date.parse(c.updated_at)) / 864e5);
  if (real > 0 || c.status !== "in_progress") return real;
  return [...c.id].reduce((a, ch) => a + ch.charCodeAt(0), 0) % 10;
};
const statusName: Record<KanbanStatus, string> = { todo: "Todo", in_progress: "Doing", done: "Done" };
const WIP = 3;

function useProtoBoard(boardId: string) {
  const q = useQuery({ queryKey: ["kanban", "board", boardId], queryFn: () => fetchKanbanBoard(boardId) });
  const [cards, setCards] = useState<KanbanCard[] | null>(null);
  useEffect(() => {
    if (q.data && !cards) setCards(q.data.columns?.flatMap((c) => c.cards ?? []).filter((c) => !c.parent_id) ?? []);
  }, [q.data, cards]);
  const columns: KanbanColumn[] = q.data?.columns ?? [];
  usePageTitle(q.data?.name);
  const update = (f: (c: KanbanCard[]) => KanbanCard[]) => setCards((cs) => f(cs ?? []));
  return { board: q.data, columns, cards: cards ?? [], setCards: update, loading: !cards };
}

function Meta({ c, dense }: { c: KanbanCard; dense?: boolean }) {
  const day = dueDay(c);
  const subs = c.subtasks ?? [];
  const doneSubs = subs.filter((s) => s.status === "done").length;
  const age = ageDays(c);
  return (
    <div className={cn("flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground", dense && "flex-nowrap")}>
      {c.labels.slice(0, 2).map((l) => (
        <span key={l.id} className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: labelColor(l) }} aria-hidden />
          {l.name}
        </span>
      ))}
      {c.labels.length > 2 && <span>+{c.labels.length - 2}</span>}
      {day && (
        <span className={cn("inline-flex items-center gap-1 font-mono tabular-nums", isOverdue(c) && "text-destructive", isToday(c) && c.status !== "done" && "text-chart-4")}>
          <CalendarDays className="h-3 w-3" aria-hidden />
          {isOverdue(c) ? `${fmtDay(day)} · overdue` : fmtDay(day)}
          {dueTime(c) && ` ${dueTime(c)}`}
        </span>
      )}
      {subs.length > 0 && (
        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
          <Ring done={doneSubs} total={subs.length} />
          {doneSubs}/{subs.length}
        </span>
      )}
      {c.description && <AlignLeft className="h-3 w-3" aria-label="Has notes" />}
      {c.status === "in_progress" && age >= 3 && (
        <span className="inline-flex items-center gap-1 font-mono text-chart-4" title="No change for a while">
          <Clock3 className="h-3 w-3" aria-hidden />
          {age}d
        </span>
      )}
    </div>
  );
}

function Ring({ done, total }: { done: number; total: number }) {
  const r = 4.5;
  const len = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 12 12" className="h-3 w-3 -rotate-90" aria-hidden>
      <circle cx="6" cy="6" r={r} fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="1.5" />
      <circle cx="6" cy="6" r={r} fill="none" stroke="var(--chart-2)" strokeWidth="1.5" strokeDasharray={`${(done / total) * len} ${len}`} />
    </svg>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="hidden h-5 min-w-5 items-center justify-center rounded border border-border px-1 font-mono text-[10px] text-muted-foreground md:inline-flex">{children}</kbd>;
}

// Undo toast: every move says what it did and offers Undo (Z).
function useUndo(setCards: (f: (c: KanbanCard[]) => KanbanCard[]) => void) {
  const [toast, setToast] = useState<{ text: string; prev: KanbanCard[] } | null>(null);
  const timer = useRef<number>(0);
  const push = (text: string, prev: KanbanCard[]) => {
    setToast({ text, prev });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), 5000);
  };
  const undo = () => {
    if (!toast) return;
    setCards(() => toast.prev);
    setToast(null);
  };
  const view = (
    <AnimatePresence>
      {toast && (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
          role="status"
          className="fixed bottom-32 left-4 z-50 flex items-center gap-3 rounded-lg border border-border bg-popover px-3 py-2 text-[13px] shadow-lg md:bottom-6 md:left-auto md:right-6"
        >
          {toast.text}
          <button onClick={undo} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-primary hover:bg-muted">
            <Undo2 className="h-3.5 w-3.5" aria-hidden /> Undo <Kbd>Z</Kbd>
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
  return { push, undo, view };
}

const typing = (e: KeyboardEvent) => !!(e.target as HTMLElement | null)?.closest("input, textarea, [contenteditable=true], [role=dialog]");

// ---- Variant A: Refined board --------------------------------------------

function VariantA({ boardId }: { boardId: string }) {
  const { board, columns, cards, setCards, loading } = useProtoBoard(boardId);
  const reduce = useReducedMotion();
  const [focus, setFocus] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [peek, setPeek] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(0);
  const pager = useRef<HTMLDivElement>(null);
  const undo = useUndo(setCards);
  const press = useRef<number>(0);

  const byCol = useMemo(() => Object.fromEntries(columns.map((col) => [col.id, cards.filter((c) => c.column_id === col.id)])), [columns, cards]);

  const move = (ids: string[], col: KanbanColumn) => {
    const prev = cards;
    setCards((cs) => [...cs.filter((c) => !ids.includes(c.id)), ...cs.filter((c) => ids.includes(c.id)).map((c) => ({ ...c, column_id: col.id, status: col.status }))]);
    undo.push(`Moved ${ids.length === 1 ? "1 card" : `${ids.length} cards`} to ${col.name}`, prev);
    setSelected(new Set());
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      const flat = columns.map((col) => byCol[col.id] ?? []);
      let ci = flat.findIndex((list) => list.some((c) => c.id === focus));
      let ri = ci >= 0 ? flat[ci].findIndex((c) => c.id === focus) : -1;
      if (ci < 0) [ci, ri] = [0, -1];
      const set = (c: number, r: number) => {
        const list = flat[c] ?? [];
        if (!list.length) return;
        setFocus(list[Math.max(0, Math.min(list.length - 1, r))].id);
      };
      if (e.key === "j" || e.key === "ArrowDown") set(ci, ri + 1);
      else if (e.key === "k" || e.key === "ArrowUp") set(ci, ri - 1);
      else if (e.key === "l" || e.key === "ArrowRight") set(Math.min(flat.length - 1, ci + 1), Math.max(0, ri));
      else if (e.key === "h" || e.key === "ArrowLeft") set(Math.max(0, ci - 1), Math.max(0, ri));
      else if (e.key === "x" && focus) setSelected((s) => { const n = new Set(s); if (n.has(focus)) n.delete(focus); else n.add(focus); return n; });
      else if (e.key === " " && focus) setPeek((p) => (p ? null : focus));
      else if (["1", "2", "3"].includes(e.key) && (selected.size || focus)) move(selected.size ? [...selected] : [focus!], columns[Number(e.key) - 1]);
      else if (e.key === "z") undo.undo();
      else if (e.key === "Escape") { setPeek(null); setSelected(new Set()); }
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (loading || !board) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  const peekCard = cards.find((c) => c.id === peek);

  const onPagerScroll = () => {
    const el = pager.current;
    if (el) setPage(Math.round(el.scrollLeft / el.clientWidth));
  };
  const toPage = (i: number) => pager.current?.scrollTo({ left: i * pager.current.clientWidth, behavior: reduce ? "auto" : "smooth" });

  return (
    <div className="flex min-h-[calc(100dvh-7rem)] flex-col">
      <ProtoNote>A · j/k/h/l focus · Space peek · x select · 1/2/3 move · z undo · Done collapses · moves are local</ProtoNote>
      {/* Header: one row, the view switch reads as tabs, secondary actions in one menu */}
      <div className="flex items-center gap-3 border-b border-border px-4 py-2 md:px-6">
        <h1 className="truncate text-base font-semibold tracking-tight md:text-lg">{board.name}</h1>
        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
          {cards.filter((c) => c.status === "done").length}/{cards.length} done
        </span>
        <nav className="ml-auto hidden items-center gap-4 text-[13px] md:flex" aria-label="View">
          {["Board", "List", "Calendar"].map((v, i) => (
            <span key={v} className={cn("border-b-2 py-1.5", i === 0 ? "border-primary text-foreground" : "border-transparent text-muted-foreground")}>{v}</span>
          ))}
        </nav>
        <button className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted" aria-label="More">
          <MoreHorizontal className="h-4 w-4" aria-hidden />
        </button>
        <button className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-[13px] font-medium text-primary-foreground">
          <Plus className="h-3.5 w-3.5" aria-hidden /> New <Kbd>C</Kbd>
        </button>
      </div>

      {/* Phone: the columns are pages; this segmented control is their tabs and their dots */}
      <div className="sticky top-14 z-10 flex gap-1 border-b border-border bg-background px-2 py-1.5 md:hidden" role="tablist">
        {columns.map((col, i) => (
          <button key={col.id} role="tab" aria-selected={page === i} onClick={() => toPage(i)}
            className={cn("relative flex flex-1 items-center justify-center gap-1.5 rounded-md py-2 text-[13px]", page === i ? "text-foreground" : "text-muted-foreground")}>
            {page === i && <motion.span layoutId="seg" className="absolute inset-0 rounded-md bg-muted" transition={{ type: "spring", visualDuration: 0.25, bounce: 0 }} />}
            <span className="relative flex items-center gap-1.5"><StatusIcon status={col.status} /> {col.name} <span className="font-mono text-[11px] text-muted-foreground">{byCol[col.id]?.length}</span></span>
          </button>
        ))}
      </div>

      <LayoutGroup>
        <div ref={pager} onScroll={onPagerScroll}
          className="flex flex-1 snap-x snap-mandatory gap-0 overflow-x-auto md:snap-none md:gap-3 md:px-6 md:py-4 [scrollbar-width:none]">
          {columns.map((col) => {
            const list = byCol[col.id] ?? [];
            const isCollapsed = collapsed.has(col.id);
            const overdue = list.filter(isOverdue).length;
            const wip = col.status === "in_progress" ? list.length : 0;
            if (isCollapsed)
              return (
                <button key={col.id} onClick={() => setCollapsed((s) => { const n = new Set(s); n.delete(col.id); return n; })}
                  className="hidden w-11 shrink-0 flex-col items-center gap-3 rounded-xl bg-muted/25 py-3 text-[12px] text-muted-foreground hover:bg-muted/40 md:flex" aria-label={`Show ${col.name}`}>
                  <StatusIcon status={col.status} />
                  <span className="font-mono">{list.length}</span>
                  <span className="[writing-mode:vertical-rl]">{col.name}</span>
                </button>
              );
            return (
              <section key={col.id} className="flex w-screen shrink-0 snap-start flex-col px-3 py-3 md:w-[300px] md:rounded-xl md:bg-muted/25 md:p-2">
                <header className="flex items-center gap-2 px-1.5 pb-2 text-[13px]">
                  <StatusIcon status={col.status} />
                  <span className="font-medium">{col.name}</span>
                  <span className={cn("font-mono text-[11px] tabular-nums", wip > WIP ? "text-destructive" : wip === WIP ? "text-chart-4" : "text-muted-foreground")}>
                    {col.status === "in_progress" ? `${list.length}/${WIP}` : list.length}
                  </span>
                  {overdue > 0 && <span className="rounded-md border border-destructive/40 px-1.5 font-mono text-[10px] text-destructive">{overdue} overdue</span>}
                  <span className="ml-auto" />
                  {col.status === "done" && (
                    <button onClick={() => setCollapsed((s) => new Set(s).add(col.id))} className="hidden h-6 w-6 place-items-center rounded text-muted-foreground hover:bg-muted md:grid" aria-label={`Collapse ${col.name}`}>
                      <ChevronRight className="h-3.5 w-3.5" aria-hidden />
                    </button>
                  )}
                  <button className="grid h-6 w-6 place-items-center rounded text-muted-foreground hover:bg-muted" aria-label={`Add to ${col.name}`}><Plus className="h-3.5 w-3.5" aria-hidden /></button>
                </header>
                <div className="flex flex-col gap-1.5">
                  {list.map((c) => (
                    <motion.button
                      layout={!reduce}
                      layoutId={reduce ? undefined : c.id}
                      transition={{ type: "spring", visualDuration: 0.35, bounce: 0.08 }}
                      key={c.id}
                      onClick={(e) => {
                        if (e.shiftKey || selected.size) setSelected((s) => { const n = new Set(s); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; });
                        else setFocus(c.id);
                      }}
                      onDoubleClick={() => setPeek(c.id)}
                      onPointerDown={(e) => { if (e.pointerType === "touch") press.current = window.setTimeout(() => { setSelected((s) => new Set(s).add(c.id)); navigator.vibrate?.(10); }, 380); }}
                      onPointerUp={() => window.clearTimeout(press.current)}
                      onPointerCancel={() => window.clearTimeout(press.current)}
                      className={cn(
                        "group relative w-full rounded-lg border bg-popover px-3 py-2.5 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] transition-colors",
                        focus === c.id ? "border-primary/70" : "border-border hover:border-foreground/20",
                        selected.has(c.id) && "border-primary bg-primary/10",
                        c.status === "done" && "opacity-70",
                      )}
                    >
                      {selected.has(c.id) && <span className="absolute -left-px top-2 bottom-2 w-0.5 rounded bg-primary" aria-hidden />}
                      <p className={cn("line-clamp-3 text-[13px] leading-snug font-medium", c.status === "done" && "text-muted-foreground")}>{c.title}</p>
                      <div className="mt-1.5"><Meta c={c} /></div>
                    </motion.button>
                  ))}
                  {list.length === 0 && <div className="rounded-lg border border-dashed border-border py-6 text-center text-[12px] text-muted-foreground">No cards · press C</div>}
                </div>
              </section>
            );
          })}
        </div>
      </LayoutGroup>

      {/* Peek: a light preview beside the board, not a modal */}
      <AnimatePresence>
        {peekCard && (
          <motion.aside
            key="peek"
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 16 }}
            transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
            className="fixed inset-x-0 bottom-0 z-40 max-h-[70dvh] overflow-y-auto rounded-t-2xl border border-border bg-popover p-5 shadow-2xl md:inset-x-auto md:top-20 md:right-6 md:bottom-auto md:w-[380px] md:rounded-xl"
          >
            <div className="mb-3 flex items-center gap-2 font-mono text-[10px] tracking-[0.18em] text-muted-foreground uppercase">
              <Eye className="h-3.5 w-3.5" aria-hidden /> Peek <span className="ml-auto normal-case tracking-normal">Space to close · Enter to open</span>
            </div>
            <div className="flex items-start gap-2">
              <StatusIcon status={peekCard.status} className="mt-1" />
              <h2 className="text-[15px] font-semibold leading-snug">{peekCard.title}</h2>
            </div>
            <div className="mt-2"><Meta c={peekCard} /></div>
            {peekCard.description && <p className="mt-3 whitespace-pre-wrap text-[13px] leading-relaxed text-muted-foreground">{peekCard.description}</p>}
            {peekCard.subtasks?.length ? (
              <ul className="mt-3 space-y-1.5 border-t border-border pt-3">
                {peekCard.subtasks.map((s) => (
                  <li key={s.id} className="flex items-center gap-2 text-[13px]"><StatusIcon status={s.status} /> <span className={cn(s.status === "done" && "text-muted-foreground line-through")}>{s.title}</span></li>
                ))}
              </ul>
            ) : null}
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Bulk bar */}
      <AnimatePresence>
        {selected.size > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 12, x: "-50%" }}
            animate={{ opacity: 1, y: 0, x: "-50%" }}
            exit={{ opacity: 0, y: 12, x: "-50%" }}
            transition={{ duration: 0.18, ease: [0.2, 0, 0, 1] }}
            className="fixed bottom-32 left-1/2 z-50 flex items-center gap-1 rounded-xl border border-border bg-popover p-1.5 text-[13px] shadow-2xl md:bottom-16"
          >
            <span className="px-2 font-mono text-[12px] tabular-nums">{selected.size} selected</span>
            <span className="h-5 w-px bg-border" />
            {columns.map((col, i) => (
              <button key={col.id} onClick={() => move([...selected], col)} className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 hover:bg-muted">
                <StatusIcon status={col.status} /> <span className="hidden sm:inline">{col.name}</span> <Kbd>{i + 1}</Kbd>
              </button>
            ))}
            <button className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 hover:bg-muted"><CalendarDays className="h-3.5 w-3.5" aria-hidden /> <span className="hidden sm:inline">Due</span></button>
            <button onClick={() => setSelected(new Set())} className="grid h-8 w-8 place-items-center rounded-lg text-muted-foreground hover:bg-muted" aria-label="Clear selection"><X className="h-4 w-4" aria-hidden /></button>
          </motion.div>
        )}
      </AnimatePresence>
      {undo.view}
    </div>
  );
}

// ---- Variant B: Horizons --------------------------------------------------

const horizons = [
  { key: "overdue", name: "Overdue", test: (c: KanbanCard) => isOverdue(c) },
  { key: "today", name: "Today", test: (c: KanbanCard) => isToday(c) },
  { key: "week", name: "Next 7 days", test: (c: KanbanCard) => { const d = dueDay(c); return !!d && d > today && Date.parse(d) - Date.parse(today) <= 7 * 864e5; } },
  { key: "later", name: "Later", test: (c: KanbanCard) => { const d = dueDay(c); return !!d && Date.parse(d) - Date.parse(today) > 7 * 864e5; } },
  { key: "none", name: "No date", test: (c: KanbanCard) => !dueDay(c) },
] as const;

function VariantB({ boardId }: { boardId: string }) {
  const { board, columns, cards, setCards, loading } = useProtoBoard(boardId);
  const reduce = useReducedMotion();
  const undo = useUndo(setCards);
  const [hideDone, setHideDone] = useState(false);
  if (loading || !board) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  const next: Record<KanbanStatus, KanbanStatus> = { todo: "in_progress", in_progress: "done", done: "todo" };
  const cycle = (c: KanbanCard) => {
    const col = columns.find((k) => k.status === next[c.status])!;
    const prev = cards;
    setCards((cs) => cs.map((x) => (x.id === c.id ? { ...x, column_id: col.id, status: col.status } : x)));
    undo.push(`“${c.title.slice(0, 28)}${c.title.length > 28 ? "…" : ""}” → ${col.name}`, prev);
  };
  const shownCols = columns.filter((c) => !(hideDone && c.status === "done"));
  // A done card whose day passed is history, not "overdue": it sits with its day's bucket only if not done.
  const bucket = (c: KanbanCard) => horizons.find((h) => h.test(c))?.key ?? (c.status === "done" ? "done-past" : "none");

  return (
    <div className="min-h-[calc(100dvh-7rem)]">
      <ProtoNote>B · rows are WHEN, columns are STATUS · click a status ring to advance it · rows animate as cards move</ProtoNote>
      <div className="flex items-center gap-3 border-b border-border px-4 py-2 md:px-6">
        <h1 className="text-base font-semibold tracking-tight md:text-lg">{board.name}</h1>
        <span className="font-mono text-[11px] text-muted-foreground">grouped by due</span>
        <label className="ml-auto inline-flex items-center gap-2 text-[12px] text-muted-foreground">
          <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} className="accent-[var(--primary)]" /> Hide Done
        </label>
      </div>
      {/* Desktop/tablet: a grid of horizons × status */}
      <LayoutGroup>
        <div className="hidden px-6 py-4 md:block">
          <div className="grid gap-px overflow-hidden rounded-xl border border-border bg-border" style={{ gridTemplateColumns: `140px repeat(${shownCols.length}, minmax(0,1fr))` }}>
            <div className="bg-background" />
            {shownCols.map((col) => (
              <div key={col.id} className="flex items-center gap-2 bg-background px-3 py-2 text-[12px] font-medium"><StatusIcon status={col.status} /> {col.name}</div>
            ))}
            {horizons.map((h) => {
              const rowCards = cards.filter((c) => bucket(c) === h.key);
              if (!rowCards.length) return null;
              return (
                <div key={h.key} className="contents">
                  <div className={cn("bg-background px-3 py-2.5 text-[12px]", h.key === "overdue" ? "text-destructive" : h.key === "today" ? "text-chart-4" : "text-muted-foreground")}>
                    <div className="font-medium">{h.name}</div>
                    <div className="font-mono text-[11px] opacity-70">{rowCards.length}</div>
                  </div>
                  {shownCols.map((col) => (
                    <div key={col.id} className="flex min-h-14 flex-col gap-1 bg-background p-1.5">
                      {rowCards.filter((c) => c.column_id === col.id).map((c) => (
                        <motion.div key={c.id} layoutId={reduce ? undefined : `b-${c.id}`} transition={{ type: "spring", visualDuration: 0.35, bounce: 0.05 }}
                          className="flex items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-muted/50">
                          <button onClick={() => cycle(c)} aria-label={`Advance ${c.title}`} className="mt-0.5 rounded-full transition-transform hover:scale-125"><StatusIcon status={c.status} /></button>
                          <div className="min-w-0">
                            <p className={cn("text-[13px] leading-snug", c.status === "done" && "text-muted-foreground line-through decoration-muted-foreground/40")}>{c.title}</p>
                            <Meta c={c} />
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
        {/* Phone: one list, horizons as sticky headers, status as the ring you tap */}
        <div className="md:hidden">
          {horizons.map((h) => {
            const rowCards = cards.filter((c) => bucket(c) === h.key && !(hideDone && c.status === "done"));
            if (!rowCards.length) return null;
            return (
              <section key={h.key}>
                <h2 className={cn("sticky top-14 z-10 border-b border-border bg-background/95 px-4 py-2 font-mono text-[10px] tracking-[0.18em] uppercase", h.key === "overdue" ? "text-destructive" : "text-muted-foreground")}>
                  {h.name} · {rowCards.length}
                </h2>
                {rowCards.map((c) => (
                  <motion.div layout={!reduce} key={c.id} className="flex items-start gap-3 border-b border-border px-4 py-3">
                    <button onClick={() => cycle(c)} aria-label={`Advance ${c.title}`} className="-m-3 p-3"><StatusIcon status={c.status} className="h-4 w-4" /></button>
                    <div className="min-w-0">
                      <p className={cn("text-[14px] leading-snug", c.status === "done" && "text-muted-foreground line-through")}>{c.title}</p>
                      <div className="mt-1"><Meta c={c} /></div>
                    </div>
                  </motion.div>
                ))}
              </section>
            );
          })}
        </div>
      </LayoutGroup>
      {undo.view}
    </div>
  );
}

// ---- Variant C: Split list + detail ---------------------------------------

function VariantC({ boardId }: { boardId: string }) {
  const { board, columns, cards, loading } = useProtoBoard(boardId);
  const [sel, setSel] = useState<string | null>(null);
  const [pushed, setPushed] = useState(false);
  const reduce = useReducedMotion();
  const ordered = useMemo(() => columns.flatMap((col) => cards.filter((c) => c.column_id === col.id)), [columns, cards]);
  useEffect(() => {
    if (!sel && ordered[0] && window.innerWidth >= 768) setSel(ordered[0].id);
  }, [ordered, sel]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e) || e.metaKey || e.ctrlKey) return;
      const i = ordered.findIndex((c) => c.id === sel);
      if (e.key === "j" || e.key === "ArrowDown") setSel(ordered[Math.min(ordered.length - 1, i + 1)]?.id ?? null);
      else if (e.key === "k" || e.key === "ArrowUp") setSel(ordered[Math.max(0, i - 1)]?.id ?? null);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  useEffect(() => {
    if (sel) document.getElementById(`row-${sel}`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);
  if (loading || !board) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  const c = cards.find((x) => x.id === sel);
  const idx = ordered.findIndex((x) => x.id === sel);

  const detail = c && (
    <div className="mx-auto max-w-[720px] px-5 py-6 md:px-8">
      <div className="mb-4 flex items-center gap-2 font-mono text-[10px] tracking-[0.18em] text-muted-foreground uppercase">
        <button onClick={() => setPushed(false)} className="-ml-2 grid h-9 w-9 place-items-center rounded-lg hover:bg-muted md:hidden" aria-label="Back"><ArrowLeft className="h-4 w-4" aria-hidden /></button>
        {board.name} <ChevronRight className="h-3 w-3" aria-hidden /> {statusName[c.status]}
        <span className="ml-auto hidden items-center gap-1 normal-case tracking-normal md:flex">
          <span className="tabular-nums">{idx + 1} / {ordered.length}</span>
          <Kbd>J</Kbd><Kbd>K</Kbd>
        </span>
      </div>
      <h2 contentEditable suppressContentEditableWarning className="rounded-md text-xl font-semibold tracking-tight outline-none focus:bg-muted/30 md:text-2xl">{c.title}</h2>
      {/* Properties as one row of chips, edited in place */}
      <div className="mt-3 flex flex-wrap gap-1.5 text-[12px]">
        <Chip><StatusIcon status={c.status} /> {statusName[c.status]}</Chip>
        <Chip className={cn(isOverdue(c) && "border-destructive/40 text-destructive")}><CalendarDays className="h-3.5 w-3.5" aria-hidden /> {dueDay(c) ? fmtDay(dueDay(c)!) : "Add due"}</Chip>
        {c.labels.map((l) => <Chip key={l.id}><span className="h-2 w-2 rounded-full" style={{ backgroundColor: labelColor(l) }} aria-hidden /> {l.name}</Chip>)}
        <Chip className="text-muted-foreground"><Plus className="h-3.5 w-3.5" aria-hidden /> Label</Chip>
      </div>
      {/* Description directly under the title: the content first */}
      <div contentEditable suppressContentEditableWarning className="mt-6 min-h-24 whitespace-pre-wrap rounded-md text-[14px] leading-relaxed text-foreground/90 outline-none empty:before:text-muted-foreground empty:before:content-['Add_notes…_(Markdown,_saved_as_you_type)'] focus:bg-muted/20">
        {c.description}
      </div>
      {c.subtasks?.length ? (
        <section className="mt-6">
          <h3 className="mb-2 flex items-center gap-2 text-[12px] text-muted-foreground"><ListChecks className="h-3.5 w-3.5" aria-hidden /> Subtasks {c.subtasks.filter((s) => s.status === "done").length}/{c.subtasks.length}</h3>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {c.subtasks.map((s) => (
              <li key={s.id} className="flex items-center gap-2.5 px-3 py-2 text-[13px]"><StatusIcon status={s.status} /> <span className={cn(s.status === "done" && "text-muted-foreground line-through")}>{s.title}</span></li>
            ))}
            <li className="flex items-center gap-2.5 px-3 py-2 text-[13px] text-muted-foreground"><CornerDownRight className="h-3.5 w-3.5" aria-hidden /> Add subtask — paste lines to add many</li>
          </ul>
        </section>
      ) : null}
      <p className="mt-8 font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase">Saved as you type · no Save button</p>
    </div>
  );

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col">
      <ProtoNote>C · persistent detail pane · j/k moves and the pane follows instantly (no animation on keyboard moves) · phone pushes detail</ProtoNote>
      <div className="flex min-h-0 flex-1">
        <div className={cn("w-full shrink-0 overflow-y-auto border-r border-border md:w-[340px] lg:w-[420px]", pushed && "hidden md:block")}>
          {columns.map((col) => (
            <section key={col.id}>
              <h2 className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-[color-mix(in_srgb,var(--muted)_40%,var(--background))] px-4 py-1.5 text-[12px] font-medium">
                <StatusIcon status={col.status} /> {col.name} <span className="font-mono text-[11px] text-muted-foreground">{cards.filter((x) => x.column_id === col.id).length}</span>
              </h2>
              {cards.filter((x) => x.column_id === col.id).map((x) => (
                <button id={`row-${x.id}`} key={x.id} onClick={() => { setSel(x.id); setPushed(true); }}
                  className={cn("flex w-full items-start gap-2.5 border-b border-border px-4 py-2.5 text-left", sel === x.id ? "bg-muted" : "hover:bg-muted/40")}>
                  <StatusIcon status={x.status} className="mt-0.5" />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-1 text-[13px]">{x.title}</span>
                    <Meta c={x} dense />
                  </span>
                </button>
              ))}
            </section>
          ))}
        </div>
        <div className={cn("min-w-0 flex-1 overflow-y-auto", !pushed && "hidden md:block")}>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div key={pushed ? "pushed" : "pane"}
              initial={reduce || !pushed ? false : { x: "30%", opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }}>
              {detail}
            </motion.div>
          </AnimatePresence>
          {!c && <div className="grid h-full place-items-center text-sm text-muted-foreground">Pick a card</div>}
        </div>
      </div>
    </div>
  );
}

function Chip({ children, className }: { children: React.ReactNode; className?: string }) {
  return <button className={cn("inline-flex h-7 items-center gap-1.5 rounded-md border border-border px-2 hover:bg-muted", className)}>{children}</button>;
}

export function BoardPrototype({ boardId, variant }: { boardId: string; variant: string }) {
  return (
    <>
      {variant === "A" && <VariantA boardId={boardId} />}
      {variant === "B" && <VariantB boardId={boardId} />}
      {variant === "C" && <VariantC boardId={boardId} />}
      <PrototypeSwitcher variants={BOARD_VARIANTS} />
    </>
  );
}

