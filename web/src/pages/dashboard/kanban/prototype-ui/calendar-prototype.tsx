// PROTOTYPE (UI audit, 2026-12). Throwaway: two takes on the Calendar, on
// the real route behind ?variant=A|B, with every board's real cards. Moves
// (dropping a card on a day) are local state only.
//   A  Planner: month/week that slide in the direction you travel, keys
//      (t, j/k or ←/→, m/w), swipe on touch, an Unscheduled + Overdue tray
//      you drag cards out of onto a day, colour = board, shape = status.
//   B  Agenda river: one continuous, scrolling agenda with sticky day
//      headers, quiet days folded, a week strip that follows your scroll,
//      and a mini month to jump. Phone-first; desktop adds a rail.
import { useEffect, useMemo, useRef, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion, type PanInfo } from "motion/react";
import { ChevronLeft, ChevronRight, GripVertical, Inbox, TriangleAlert, Undo2 } from "lucide-react";

import { fetchKanbanBoards, fetchKanbanCards } from "@/lib/kanban";
import { cn } from "@/lib/utils";
import { PrototypeSwitcher, ProtoNote } from "@/components/prototype-switcher";
import type { KanbanBoard, KanbanCard } from "@/types/kanban";
import { StatusIcon } from "../kanban-ui";

export const CALENDAR_VARIANTS = [
  { key: "A", name: "Planner + tray" },
  { key: "B", name: "Agenda river" },
];

// ---- dates ------------------------------------------------------------------
const iso = (d: Date) => d.toLocaleDateString("en-CA");
const parse = (s: string) => new Date(s + "T12:00");
const addDays = (s: string, n: number) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const today = iso(new Date());
const startOfWeek = (s: string) => { const d = parse(s); d.setDate(d.getDate() - d.getDay()); return iso(d); };
const monthDays = (anchor: string) => {
  const first = anchor.slice(0, 8) + "01";
  const start = startOfWeek(first);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
};
const weekDays = (anchor: string) => Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(anchor), i));
const shiftMonth = (s: string, n: number) => { const d = parse(s.slice(0, 8) + "01"); d.setMonth(d.getMonth() + n); return iso(d); };
const fmt = (s: string, o: Intl.DateTimeFormatOptions) => parse(s).toLocaleDateString([], o);
const isoWeek = (s: string) => {
  const d = parse(s);
  d.setDate(d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const w1 = new Date(d.getFullYear(), 0, 4);
  return 1 + Math.round(((d.getTime() - w1.getTime()) / 864e5 - 3 + ((w1.getDay() + 6) % 7)) / 7);
};

// ---- data -------------------------------------------------------------------
type Item = { card: KanbanCard; board: KanbanBoard; day: string | null; start: string | null; time: string | null };
const boardHue = (id: string) => `var(--chart-${([...id].reduce((a, c) => a + c.charCodeAt(0), 0) % 5) + 1})`;

function useItems() {
  const boardsQ = useQuery({ queryKey: ["kanban", "boards"], queryFn: fetchKanbanBoards });
  const boards = (boardsQ.data ?? []).filter((b) => b.created_at);
  const qs = useQueries({ queries: boards.map((b) => ({ queryKey: ["kanban", "board", b.id, "cards"], queryFn: () => fetchKanbanCards(b.id) })) });
  const base = useMemo<Item[]>(
    () =>
      qs.flatMap((q, i) =>
        (q.data ?? []).filter((c) => !c.archived_at).map((card) => {
          const due = card.due;
          const day = due ? ("date" in due ? due.date : due.at.slice(0, 10)) : null;
          const time = due && "at" in due ? new Date(due.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : null;
          return { card, board: boards[i], day, start: due?.start ?? null, time };
        }),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [qs.map((q) => q.dataUpdatedAt).join()],
  );
  const [moved, setMoved] = useState<Record<string, string | null>>({});
  const items = base.map((it) => (it.card.id in moved ? { ...it, day: moved[it.card.id], start: null, time: null } : it));
  return { items, moved, setMoved, loading: boardsQ.isLoading };
}
const onAgendaDay = (it: Item, d: string) => onDay(it, d) && (!it.start || d === it.start || d === it.day || d === today);
const onDay = (it: Item, d: string) => !!it.day && (it.start ? it.start <= d && d <= it.day : it.day === d);
const overdue = (it: Item) => !!it.day && it.day < today && it.card.status !== "done";

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="hidden h-5 min-w-5 items-center justify-center rounded border border-border px-1 font-mono text-[10px] text-muted-foreground md:inline-flex">{children}</kbd>;
}

function Pill({ it, d, draggable }: { it: Item; d?: string; draggable?: boolean }) {
  const isStart = !it.start || d === it.start || (d && parse(d).getDay() === 0);
  const isEnd = !it.start || d === it.day || (d && parse(d).getDay() === 6);
  const span = !!it.start;
  return (
    <div
      draggable={draggable}
      onDragStart={(e) => e.dataTransfer.setData("text/card", it.card.id)}
      title={`${it.card.title} · ${it.board.name}`}
      className={cn(
        "flex h-5 min-w-0 items-center gap-1 px-1.5 text-[11px] leading-none",
        span ? "bg-[color-mix(in_srgb,var(--hue)_22%,transparent)]" : "rounded",
        span && isStart && "ml-0.5 rounded-l",
        span && isEnd && "mr-0.5 rounded-r",
        span && !isStart && "-ml-px",
        span && !isEnd && "-mr-px",
        !span && "hover:bg-muted",
        overdue(it) && "text-destructive",
        it.card.status === "done" && "text-muted-foreground line-through",
        draggable && "cursor-grab active:cursor-grabbing",
      )}
      style={{ ["--hue" as string]: boardHue(it.board.id) }}
    >
      {!span && <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: boardHue(it.board.id) }} aria-hidden />}
      {(isStart || !span) && (
        <>
          {it.time && <span className="font-mono text-muted-foreground">{it.time.replace(/:00|\s/g, "").toLowerCase()}</span>}
          <span className="truncate">{it.card.title}</span>
        </>
      )}
    </div>
  );
}

function useToast() {
  const [t, setT] = useState<{ text: string; undo: () => void } | null>(null);
  const timer = useRef(0);
  const show = (text: string, undo: () => void) => { setT({ text, undo }); clearTimeout(timer.current); timer.current = window.setTimeout(() => setT(null), 5000); };
  const view = (
    <AnimatePresence>
      {t && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.18 }}
          className="fixed right-6 bottom-6 z-50 flex items-center gap-3 rounded-lg border border-border bg-popover px-3 py-2 text-[13px] shadow-lg">
          {t.text}
          <button onClick={() => { t.undo(); setT(null); }} className="inline-flex items-center gap-1 text-primary"><Undo2 className="h-3.5 w-3.5" aria-hidden /> Undo</button>
        </motion.div>
      )}
    </AnimatePresence>
  );
  return { show, view };
}

// ---- Variant A: Planner + tray ----------------------------------------------
function VariantA() {
  const { items, setMoved, loading } = useItems();
  const reduce = useReducedMotion();
  const [mode, setMode] = useState<"month" | "week">("month");
  const [anchor, setAnchor] = useState(today);
  const [dir, setDir] = useState(0);
  const [sel, setSel] = useState(today);
  const [over, setOver] = useState<string | null>(null);
  const toast = useToast();
  const step = (n: number) => { setDir(n); setAnchor((a) => (mode === "month" ? shiftMonth(a, n) : addDays(a, 7 * n))); };
  const goToday = () => { setDir(anchor < today ? 1 : -1); setAnchor(today); setSel(today); };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea") || e.metaKey || e.ctrlKey || e.shiftKey) return;
      if (e.key === "j" || e.key === "ArrowRight") step(1);
      else if (e.key === "k" || e.key === "ArrowLeft") step(-1);
      else if (e.key === "t") goToday();
      else if (e.key === "m") setMode("month");
      else if (e.key === "w") setMode("week");
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  if (loading) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  const days = mode === "month" ? monthDays(anchor) : weekDays(anchor);
  const unscheduled = items.filter((i) => !i.day && i.card.status !== "done" && !i.card.parent_id);
  const late = items.filter(overdue);
  const drop = (id: string, d: string | null) => {
    const prev = items.find((i) => i.card.id === id);
    setMoved((m) => ({ ...m, [id]: d }));
    toast.show(d ? `Due ${fmt(d, { weekday: "short", month: "short", day: "numeric" })}` : "Unscheduled", () => setMoved((m) => ({ ...m, [id]: prev?.day ?? null })));
  };
  const title = mode === "month" ? fmt(anchor, { month: "long", year: "numeric" }) : `${fmt(days[0], { month: "short", day: "numeric" })} – ${fmt(days[6], { month: "short", day: "numeric" })}`;
  const onPanEnd = (_: unknown, info: PanInfo) => {
    if (Math.abs(info.offset.x) > 60 || Math.abs(info.velocity.x) > 400) step(info.offset.x < 0 ? 1 : -1);
  };
  const selItems = items.filter((i) => onDay(i, sel));

  return (
    <div className="flex min-h-[calc(100dvh-7rem)] flex-col">
      <ProtoNote>A · j/k or ←/→ page · t today · m/w view · swipe on touch · drag from the tray onto a day · colour = board, ring = status</ProtoNote>
      <div className="flex items-center gap-2 border-b border-border px-4 py-2 md:px-6">
        <div className="relative h-7 min-w-0 overflow-hidden">
          <AnimatePresence mode="popLayout" initial={false} custom={dir}>
            <motion.h1 key={title} custom={dir}
              initial={reduce ? { opacity: 0 } : { y: dir * 14, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={reduce ? { opacity: 0 } : { y: dir * -14, opacity: 0 }}
              transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
              className="text-base font-semibold whitespace-nowrap tracking-tight md:text-lg">{title}</motion.h1>
          </AnimatePresence>
        </div>
        <span className="hidden font-mono text-[11px] text-muted-foreground md:inline">W{isoWeek(mode === "month" ? sel : anchor)}</span>
        {late.length > 0 && <span className="inline-flex items-center gap-1 rounded-md border border-destructive/40 px-1.5 font-mono text-[10px] text-destructive"><TriangleAlert className="h-3 w-3" aria-hidden />{late.length} overdue</span>}
        <div className="ml-auto flex items-center gap-1">
          <div className="hidden rounded-lg border border-border p-0.5 text-[12px] sm:flex">
            {(["month", "week"] as const).map((m) => (
              <button key={m} onClick={() => setMode(m)} className={cn("relative rounded-md px-2.5 py-1 capitalize", mode === m ? "text-foreground" : "text-muted-foreground")}>
                {mode === m && <motion.span layoutId="calmode" className="absolute inset-0 rounded-md bg-muted" transition={{ type: "spring", visualDuration: 0.2, bounce: 0 }} />}
                <span className="relative">{m}</span>
              </button>
            ))}
          </div>
          <button onClick={goToday} className={cn("h-8 rounded-lg px-2.5 text-[12px]", anchor.slice(0, 7) === today.slice(0, 7) && mode === "month" ? "text-muted-foreground" : "border border-border text-foreground")}>Today <Kbd>T</Kbd></button>
          <button onClick={() => step(-1)} aria-label="Previous" className="grid h-8 w-8 place-items-center rounded-lg hover:bg-muted"><ChevronLeft className="h-4 w-4" aria-hidden /></button>
          <button onClick={() => step(1)} aria-label="Next" className="grid h-8 w-8 place-items-center rounded-lg hover:bg-muted"><ChevronRight className="h-4 w-4" aria-hidden /></button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 overflow-hidden px-2 py-2 md:px-6 md:py-3">
          <div className="grid grid-cols-7 pb-1 text-center font-mono text-[10px] tracking-[0.18em] text-muted-foreground uppercase">
            {weekDays(today).map((d) => <span key={d}>{fmt(d, { weekday: "narrow" })}<span className="hidden md:inline">{fmt(d, { weekday: "short" }).slice(1)}</span></span>)}
          </div>
          <AnimatePresence mode="popLayout" initial={false} custom={dir}>
            <motion.div
              key={mode + anchor.slice(0, mode === "month" ? 7 : 10)}
              custom={dir}
              initial={reduce ? { opacity: 0 } : { x: `${dir * 8}%`, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={reduce ? { opacity: 0 } : { x: `${dir * -8}%`, opacity: 0 }}
              transition={{ duration: 0.24, ease: [0.2, 0, 0, 1] }}
              onPanEnd={onPanEnd}
              className={cn("grid touch-pan-y grid-cols-7 gap-px overflow-hidden rounded-xl border border-border bg-border", mode === "week" && "min-h-[60dvh]")}
            >
              {days.map((d) => {
                const inMonth = mode === "week" || d.slice(0, 7) === anchor.slice(0, 7);
                const list = items.filter((i) => onDay(i, d)).sort((a, b) => Number(!!b.start) - Number(!!a.start));
                const max = mode === "week" ? 12 : 3;
                return (
                  <div key={d}
                    onClick={() => setSel(d)}
                    onDragOver={(e) => { e.preventDefault(); setOver(d); }}
                    onDragLeave={() => setOver((o) => (o === d ? null : o))}
                    onDrop={(e) => { e.preventDefault(); setOver(null); drop(e.dataTransfer.getData("text/card"), d); }}
                    className={cn("flex min-h-16 flex-col gap-0.5 bg-background pb-1 md:min-h-24", !inMonth && "bg-[color-mix(in_srgb,var(--muted)_25%,var(--background))]", over === d && "bg-primary/10 outline-2 -outline-offset-2 outline-primary", sel === d && "md:bg-muted/30")}>
                    <span className={cn("m-1 grid h-6 w-6 place-items-center self-center rounded-full font-mono text-[11px] tabular-nums md:self-start",
                      d === today ? "bg-primary font-semibold text-primary-foreground" : inMonth ? "text-foreground" : "text-muted-foreground/50",
                      sel === d && d !== today && "ring-1 ring-foreground/40")}>
                      {Number(d.slice(8))}
                    </span>
                    {/* Phone: dots. md+: titled pills, then +N */}
                    <div className="flex flex-wrap justify-center gap-0.5 px-1 md:hidden">
                      {list.slice(0, 4).map((i) => <span key={i.card.id} className={cn("h-1.5 w-1.5 rounded-full", i.card.status === "done" && "opacity-40")} style={{ background: overdue(i) ? "var(--destructive)" : boardHue(i.board.id) }} />)}
                    </div>
                    <div className="hidden flex-col gap-0.5 md:flex">
                      {list.slice(0, max).map((i) => <Pill key={i.card.id} it={i} d={d} draggable />)}
                      {list.length > max && <button className="mx-1.5 text-left text-[11px] text-muted-foreground hover:text-foreground">+{list.length - max} more</button>}
                    </div>
                  </div>
                );
              })}
            </motion.div>
          </AnimatePresence>
          {/* Selected day's agenda: the phone's main reading surface, desktop's detail */}
          <section className="mt-3 lg:hidden">
            <h2 className="px-1 pb-1 font-mono text-[10px] tracking-[0.18em] text-muted-foreground uppercase">{sel === today ? "Today" : fmt(sel, { weekday: "long", month: "short", day: "numeric" })} · {selItems.length}</h2>
            {selItems.map((i) => (
              <div key={i.card.id} className="flex items-center gap-2.5 border-b border-border px-1 py-2.5 text-[13px]">
                <StatusIcon status={i.card.status} />
                <span className="min-w-0 flex-1 truncate">{i.card.title}</span>
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: boardHue(i.board.id) }} aria-hidden />
                <span className="font-mono text-[11px] text-muted-foreground">{i.time ?? i.board.name}</span>
              </div>
            ))}
            {!selItems.length && <p className="px-1 py-3 text-[13px] text-muted-foreground">Nothing due. Tap a day to see it.</p>}
          </section>
        </div>

        {/* Tray: what has no day yet, and what slipped */}
        <aside className="hidden w-[280px] shrink-0 overflow-y-auto border-l border-border lg:block"
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e.dataTransfer.getData("text/card"), null)}>
          {late.length > 0 && (
            <section className="border-b border-border p-3">
              <h2 className="mb-2 flex items-center gap-2 text-[12px] font-medium text-destructive"><TriangleAlert className="h-3.5 w-3.5" aria-hidden /> Overdue {late.length}
                <button onClick={() => late.forEach((i) => drop(i.card.id, today))} className="ml-auto rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground">All → today</button>
              </h2>
              {late.map((i) => <TrayRow key={i.card.id} it={i} />)}
            </section>
          )}
          <section className="p-3">
            <h2 className="mb-2 flex items-center gap-2 text-[12px] font-medium"><Inbox className="h-3.5 w-3.5 text-muted-foreground" aria-hidden /> Unscheduled <span className="font-mono text-[11px] text-muted-foreground">{unscheduled.length}</span></h2>
            {unscheduled.map((i) => <TrayRow key={i.card.id} it={i} />)}
            <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">Drag onto a day to set its due. Drop back here to clear it.</p>
          </section>
          <section className="border-t border-border p-3">
            <h2 className="mb-2 text-[12px] font-medium">Boards</h2>
            {[...new Map(items.map((i) => [i.board.id, i.board])).values()].map((b) => (
              <label key={b.id} className="flex items-center gap-2 py-1 text-[12px]"><input type="checkbox" defaultChecked className="accent-[var(--primary)]" /><span className="h-2 w-2 rounded-full" style={{ background: boardHue(b.id) }} />{b.name}</label>
            ))}
          </section>
        </aside>
      </div>
      {toast.view}
    </div>
  );
}

function TrayRow({ it }: { it: Item }) {
  return (
    <div draggable onDragStart={(e) => e.dataTransfer.setData("text/card", it.card.id)}
      className="group mb-1 flex cursor-grab items-center gap-2 rounded-lg border border-border bg-popover px-2 py-1.5 text-[12px] active:cursor-grabbing">
      <GripVertical className="h-3.5 w-3.5 text-muted-foreground/50 group-hover:text-muted-foreground" aria-hidden />
      <StatusIcon status={it.card.status} />
      <span className="min-w-0 flex-1 truncate">{it.card.title}</span>
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: boardHue(it.board.id) }} aria-hidden />
    </div>
  );
}

// ---- Variant B: Agenda river ------------------------------------------------
function VariantB() {
  const { items, loading } = useItems();
  const reduce = useReducedMotion();
  const [visible, setVisible] = useState(today);
  const [month, setMonth] = useState(today);
  const scroller = useRef<HTMLDivElement>(null);
  const from = addDays(startOfWeek(today), -14);
  const days = Array.from({ length: 70 }, (_, i) => addDays(from, i));
  // Fold runs of empty days into one quiet line.
  const rows = useMemo(() => {
    const out: ({ kind: "day"; d: string } | { kind: "quiet"; from: string; to: string })[] = [];
    for (const d of days) {
      const has = items.some((i) => onAgendaDay(i, d)) || d === today;
      const last = out[out.length - 1];
      if (has) out.push({ kind: "day", d });
      else if (last?.kind === "quiet") last.to = d;
      else out.push({ kind: "quiet", from: d, to: d });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length, items.map((i) => i.day).join()]);

  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (es) => {
        const top = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setVisible((top.target as HTMLElement).dataset.day!);
      },
      { root, rootMargin: "0px 0px -70% 0px" },
    );
    root.querySelectorAll("[data-day]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [rows]);
  // Land on today, and stay there while cards are still arriving, until the
  // reader scrolls themselves.
  const touched = useRef(false);
  useEffect(() => {
    if (!touched.current) requestAnimationFrame(() => jump(today, false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows]);
  const jump = (d: string, smooth = true) => {
    const el = scroller.current?.querySelector(`[data-day="${d}"]`) ?? scroller.current?.querySelector(`[data-from][data-to]`);
    const target = [...(scroller.current?.querySelectorAll<HTMLElement>("[data-day],[data-from]") ?? [])].find((e) => (e.dataset.day ?? e.dataset.to!) >= d) ?? el;
    (target as HTMLElement | null)?.scrollIntoView({ block: "start", behavior: smooth && !reduce ? "smooth" : "auto" });
  };
  if (loading) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  const week = weekDays(visible);

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col">
      <ProtoNote>B · one scrolling agenda · the week strip follows your scroll · tap a day or the mini month to jump · empty days fold</ProtoNote>
      <div className="flex min-h-0 flex-1">
        {/* Desktop rail: mini month with load dots */}
        <aside className="hidden w-[280px] shrink-0 border-r border-border p-4 md:block">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[13px] font-medium">{fmt(month, { month: "long", year: "numeric" })}</span>
            <span className="flex">
              <button onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month" className="grid h-7 w-7 place-items-center rounded-md hover:bg-muted"><ChevronLeft className="h-4 w-4" aria-hidden /></button>
              <button onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month" className="grid h-7 w-7 place-items-center rounded-md hover:bg-muted"><ChevronRight className="h-4 w-4" aria-hidden /></button>
            </span>
          </div>
          <div className="grid grid-cols-7 text-center font-mono text-[10px] text-muted-foreground">{week.map((d) => <span key={d} className="py-1">{fmt(d, { weekday: "narrow" })}</span>)}</div>
          <div className="grid grid-cols-7 text-center">
            {monthDays(month).map((d) => {
              const n = items.filter((i) => onDay(i, d) && i.card.status !== "done").length;
              const inWeek = week.includes(d);
              return (
                <button key={d} onClick={() => jump(d)} className={cn("relative flex h-9 flex-col items-center justify-center font-mono text-[11px] tabular-nums", d.slice(0, 7) !== month.slice(0, 7) && "text-muted-foreground/40", inWeek && "bg-muted/50", d === today && "font-semibold text-primary")}>
                  {Number(d.slice(8))}
                  <span className="mt-0.5 h-1 rounded-full bg-chart-4" style={{ width: Math.min(n, 4) * 3, opacity: n ? 1 : 0 }} />
                </button>
              );
            })}
          </div>
          <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">Bar under a day = how much is open on it. The shaded row is the week you're reading.</p>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Week strip that tracks the scroll */}
          <div className="border-b border-border px-2 py-2 md:px-6">
            <div className="mb-1 flex items-center px-2 text-[13px]">
              <span className="font-medium">{fmt(visible, { month: "long" })}</span>
              <span className="ml-2 font-mono text-[11px] text-muted-foreground">W{isoWeek(visible)}</span>
              <button onClick={() => jump(today)} className="ml-auto rounded-md border border-border px-2 py-0.5 text-[12px]">Today</button>
            </div>
            <div className="grid grid-cols-7">
              {week.map((d) => (
                <button key={d} onClick={() => jump(d)} className="relative flex flex-col items-center gap-0.5 rounded-lg py-1">
                  {d === visible && <motion.span layoutId="weekdot" className="absolute inset-0 rounded-lg bg-muted" transition={{ type: "spring", visualDuration: 0.25, bounce: 0 }} />}
                  <span className="relative font-mono text-[10px] text-muted-foreground uppercase">{fmt(d, { weekday: "narrow" })}</span>
                  <span className={cn("relative grid h-7 w-7 place-items-center rounded-full font-mono text-[13px] tabular-nums", d === today && "bg-primary text-primary-foreground")}>{Number(d.slice(8))}</span>
                  <span className="relative flex h-1.5 gap-0.5">{items.filter((i) => onDay(i, d)).slice(0, 3).map((i) => <span key={i.card.id} className="h-1 w-1 rounded-full" style={{ background: overdue(i) ? "var(--destructive)" : boardHue(i.board.id) }} />)}</span>
                </button>
              ))}
            </div>
          </div>
          <div ref={scroller} onWheel={() => (touched.current = true)} onTouchMove={() => (touched.current = true)} className="min-h-0 flex-1 overflow-y-auto pb-40">
            {rows.map((r) =>
              r.kind === "quiet" ? (
                <div key={r.from} data-from={r.from} data-to={r.to} className="flex items-center gap-3 px-4 py-2 font-mono text-[11px] text-muted-foreground/60 md:px-8">
                  <span className="h-px flex-1 bg-border" />
                  {r.from === r.to ? fmt(r.from, { weekday: "short", day: "numeric" }) : `${fmt(r.from, { month: "short", day: "numeric" })} – ${fmt(r.to, { month: "short", day: "numeric" })}`} · nothing due
                  <span className="h-px flex-1 bg-border" />
                </div>
              ) : (
                <section key={r.d} data-day={r.d}>
                  <h2 className={cn("sticky top-0 z-10 flex items-baseline gap-2 border-b border-border bg-background/95 px-4 py-2 md:px-8", r.d < today && "text-muted-foreground")}>
                    <span className={cn("text-[13px] font-semibold", r.d === today && "text-primary")}>{r.d === today ? "Today" : r.d === addDays(today, 1) ? "Tomorrow" : fmt(r.d, { weekday: "long" })}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">{fmt(r.d, { month: "short", day: "numeric" })}</span>
                  </h2>
                  {items.filter((i) => onAgendaDay(i, r.d)).map((i) => (
                    <div key={i.card.id} className="flex items-center gap-3 px-4 py-2.5 hover:bg-muted/30 md:px-8">
                      <span className="w-14 shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">{i.time ?? (i.start ? (r.d === i.start ? "starts" : r.d === i.day ? "ends" : "ongoing") : "all day")}</span>
                      <span className="h-6 w-0.5 shrink-0 rounded" style={{ background: boardHue(i.board.id) }} aria-hidden />
                      <StatusIcon status={i.card.status} />
                      <span className={cn("min-w-0 flex-1 truncate text-[13px]", i.card.status === "done" && "text-muted-foreground line-through", overdue(i) && "text-destructive")}>{i.card.title}</span>
                      <span className="hidden text-[11px] text-muted-foreground sm:inline">{i.board.name}</span>
                    </div>
                  ))}
                  {r.d === today && !items.some((i) => onDay(i, r.d)) && <p className="px-4 py-3 text-[13px] text-muted-foreground md:px-8">Nothing due today.</p>}
                </section>
              ),
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export function CalendarPrototype({ variant }: { variant: string }) {
  return (
    <>
      {variant === "A" && <VariantA />}
      {variant === "B" && <VariantB />}
      <PrototypeSwitcher variants={CALENDAR_VARIANTS} />
    </>
  );
}

