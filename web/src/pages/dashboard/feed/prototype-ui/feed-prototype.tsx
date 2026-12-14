// PROTOTYPE (UI audit, 2026-12). Throwaway: two takes on the Feed, on the
// real route behind ?variant=A|B, reading the real notes. Posting, pinning
// and "make card" here are local state only.
//   A  Stream: full-width rows (no bubbles), sticky day headers that jump
//      to a date, a hover action bar with single keys, replies folded into
//      their parent as a thread, a "new since last visit" line, and a one-
//      line composer whose extras live behind + and /.
//   B  Capture-first: the composer on top (big, always ready), type filter
//      chips with counts, and a compact day-grouped digest below; a note's
//      actions are a swipe/long-press sheet on phones.
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  BanknoteArrowUp,
  BellRing,
  CalendarSearch,
  Copy,
  CornerDownRight,
  MessageSquareText,
  Paperclip,
  Pin,
  Plus,
  Reply,
  SendHorizontal,
  SquareKanban,
  X,
} from "lucide-react";

import { dayKey, dayLabel, fetchFeed } from "@/lib/feed";
import { cn } from "@/lib/utils";
import { PrototypeSwitcher, ProtoNote } from "@/components/prototype-switcher";
import type { Note } from "@/types/feed";

export const FEED_VARIANTS = [
  { key: "A", name: "Stream" },
  { key: "B", name: "Capture-first" },
];

const time = (s: string) => new Date(s).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function useNotes() {
  const q = useQuery({ queryKey: ["prototype", "feed"], queryFn: () => fetchFeed() });
  const [local, setLocal] = useState<Note[]>([]);
  const [pinned, setPinned] = useState<Set<string>>(new Set());
  const [carded, setCarded] = useState<Set<string>>(new Set());
  const notes = [...(q.data?.notes ?? []), ...local].filter((n) => !n.archived_at);
  const post = (text: string) =>
    setLocal((l) => [...l, { id: crypto.randomUUID(), text, link: null, archived_at: null, posted_at: new Date().toISOString(), origin: "feed", created_at: "", updated_at: "" }]);
  return { notes, post, pinned, setPinned, carded, setCarded, loading: q.isLoading };
}

function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="hidden h-5 min-w-5 items-center justify-center rounded border border-border px-1 font-mono text-[10px] text-muted-foreground md:inline-flex">{children}</kbd>;
}

function Body({ n }: { n: Note }) {
  if (n.link) return <span className="text-muted-foreground italic">Linked record</span>;
  return <span className="whitespace-pre-wrap">{n.text}</span>;
}

// ---- A: Stream ----------------------------------------------------------------
function VariantA() {
  const { notes, post, pinned, setPinned, carded, setCarded, loading } = useNotes();
  const reduce = useReducedMotion();
  const [draft, setDraft] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [plus, setPlus] = useState(false);
  const [replyTo, setReplyTo] = useState<Note | null>(null);
  // Fold replies under their parent; the stream shows roots only.
  const { roots, replies } = useMemo(() => {
    const replies = new Map<string, Note[]>();
    const roots: Note[] = [];
    for (const n of notes) {
      const parent = n.reply_to?.note?.id;
      if (parent && notes.some((m) => m.id === parent)) replies.set(parent, [...(replies.get(parent) ?? []), n]);
      else roots.push(n);
    }
    return { roots, replies };
  }, [notes]);
  const days = useMemo(() => {
    const out: { key: string; label: string; notes: Note[] }[] = [];
    for (const n of roots) {
      const k = dayKey(n.posted_at);
      if (out.at(-1)?.key === k) out.at(-1)!.notes.push(n);
      else out.push({ key: k, label: dayLabel(new Date(n.posted_at)), notes: [n] });
    }
    return out;
  }, [roots]);
  const stream = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!loading) stream.current?.scrollTo({ top: stream.current.scrollHeight });
  }, [loading, roots.length]);
  // Pretend the last visit was before the last three notes.
  const lastSeen = roots.at(-4)?.posted_at ?? "";
  if (loading) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  const send = () => { if (draft.trim()) { post(draft.trim()); setDraft(""); setReplyTo(null); } };

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col">
      <ProtoNote>A · rows not bubbles · hover a note: R reply · P pin · T to card · replies fold into threads · + holds the extras</ProtoNote>
      <div className="flex items-center gap-3 border-b border-border px-4 py-2 md:px-6">
        <h1 className="text-base font-semibold tracking-tight md:text-lg">Feed</h1>
        <div className="flex gap-0.5 text-[12px]">
          {["All", "Notes", "Budget", "Pinned"].map((f, i) => (
            <span key={f} className={cn("rounded-md px-2 py-1", i === 0 ? "bg-muted text-foreground" : "text-muted-foreground")}>{f}</span>
          ))}
        </div>
        <button className="ml-auto inline-flex h-8 items-center gap-1.5 rounded-lg px-2 text-[12px] text-muted-foreground hover:bg-muted"><CalendarSearch className="h-3.5 w-3.5" aria-hidden /> <span className="hidden sm:inline">Jump to date</span></button>
      </div>
      <div ref={stream} className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[760px] pb-6">
          {days.map((d) => (
            <section key={d.key}>
              <h2 className="sticky top-0 z-10 flex items-center gap-3 bg-background px-4 py-2 md:px-6">
                <span className="h-px flex-1 bg-border" />
                <button className="rounded-full border border-border px-2.5 py-0.5 font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase hover:text-foreground">{d.label}</button>
                <span className="h-px flex-1 bg-border" />
              </h2>
              {d.notes.map((n) => {
                const th = replies.get(n.id) ?? [];
                const isNew = lastSeen && n.posted_at > lastSeen;
                return (
                  <div key={n.id}>
                    {isNew && n === roots.find((r) => r.posted_at > lastSeen) && (
                      <div className="flex items-center gap-2 px-4 py-1 md:px-6"><span className="h-px flex-1 bg-primary/60" /><span className="font-mono text-[10px] tracking-[0.14em] text-primary uppercase">New since last visit</span></div>
                    )}
                    <motion.article layout={!reduce} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, ease: [0.2, 0, 0, 1] }}
                      className="group relative flex gap-3 px-4 py-2 hover:bg-muted/30 md:px-6">
                      <span className="w-12 shrink-0 pt-0.5 text-right font-mono text-[10px] text-muted-foreground tabular-nums">{time(n.posted_at)}</span>
                      <div className="min-w-0 flex-1 text-[14px] leading-relaxed">
                        <div className="flex items-start gap-2">
                          <div className="min-w-0 flex-1 [&_*]:max-w-[65ch]"><Body n={n} /></div>
                          {pinned.has(n.id) && <Pin className="mt-1 h-3.5 w-3.5 shrink-0 text-primary" aria-label="Pinned" />}
                        </div>
                        {carded.has(n.id) && (
                          <span className="mt-1 inline-flex items-center gap-1.5 rounded-md border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground"><SquareKanban className="h-3 w-3" aria-hidden /> Card on Homelab · Todo</span>
                        )}
                        {th.length > 0 && (
                          <button onClick={() => setOpen((s) => { const x = new Set(s); if (x.has(n.id)) x.delete(n.id); else x.add(n.id); return x; })}
                            className="mt-1 inline-flex items-center gap-1.5 text-[12px] text-primary hover:underline">
                            <MessageSquareText className="h-3.5 w-3.5" aria-hidden /> {th.length} {th.length === 1 ? "reply" : "replies"} · last {time(th.at(-1)!.posted_at)}
                          </button>
                        )}
                        <AnimatePresence initial={false}>
                          {open.has(n.id) && (
                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
                              <div className="mt-1 space-y-1 border-l border-border pl-3">
                                {th.map((r) => (
                                  <div key={r.id} className="flex gap-2 text-[13px]"><CornerDownRight className="mt-1 h-3 w-3 shrink-0 text-muted-foreground" aria-hidden /><span className="flex-1"><Body n={r} /></span><span className="font-mono text-[10px] text-muted-foreground">{time(r.posted_at)}</span></div>
                                ))}
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                      {/* Hover bar: no animation, it appears instantly (high-frequency) */}
                      <div className="absolute -top-3 right-4 hidden items-center rounded-lg border border-border bg-popover p-0.5 shadow-md group-hover:flex md:right-6">
                        {[
                          { icon: Reply, label: "Reply", k: "R", on: () => setReplyTo(n) },
                          { icon: Pin, label: "Pin", k: "P", on: () => setPinned((s) => { const x = new Set(s); if (x.has(n.id)) x.delete(n.id); else x.add(n.id); return x; }) },
                          { icon: SquareKanban, label: "Make card", k: "T", on: () => setCarded((s) => new Set(s).add(n.id)) },
                          { icon: Copy, label: "Copy", k: "C", on: () => navigator.clipboard?.writeText(n.text) },
                        ].map((a) => (
                          <button key={a.label} onClick={a.on} title={`${a.label} (${a.k})`} aria-label={a.label} className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"><a.icon className="h-3.5 w-3.5" aria-hidden /></button>
                        ))}
                      </div>
                    </motion.article>
                  </div>
                );
              })}
            </section>
          ))}
        </div>
      </div>
      {/* Composer: one line; extras behind + ; reply context as a chip */}
      <div className="border-t border-border px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:px-6">
        <div className="mx-auto max-w-[760px]">
          {replyTo && (
            <div className="mb-1.5 flex items-center gap-2 rounded-md bg-muted/40 px-2 py-1 text-[12px] text-muted-foreground">
              <Reply className="h-3.5 w-3.5" aria-hidden /> <span className="truncate">Replying to “{replyTo.text}”</span>
              <button onClick={() => setReplyTo(null)} aria-label="Cancel reply" className="ml-auto"><X className="h-3.5 w-3.5" aria-hidden /></button>
            </div>
          )}
          <div className="relative flex items-end gap-1.5 rounded-xl border border-border bg-input p-1.5 focus-within:border-primary/60">
            <button onClick={() => setPlus((p) => !p)} aria-label="More" className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted", plus && "bg-muted text-foreground")}>
              <Plus className={cn("h-4 w-4 transition-transform", plus && "rotate-45")} aria-hidden />
            </button>
            <AnimatePresence>
              {plus && (
                <motion.div initial={{ opacity: 0, y: 6, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 6, scale: 0.97 }} transition={{ duration: 0.14 }}
                  className="absolute bottom-full left-0 mb-2 w-56 origin-bottom-left rounded-xl border border-border bg-popover p-1 text-[13px] shadow-xl">
                  {[[Paperclip, "Attach", "⌘U"], [SquareKanban, "Card", "/card"], [BellRing, "Reminder", "/remind"], [BanknoteArrowUp, "Expense or income", "/spend"]].map(([I, l, k]) => {
                    const Icon = I as typeof Plus;
                    return (
                      <button key={l as string} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 hover:bg-muted md:py-1.5"><Icon className="h-4 w-4 text-muted-foreground" aria-hidden /> {l as string}<span className="ml-auto font-mono text-[10px] text-muted-foreground">{k as string}</span></button>
                    );
                  })}
                </motion.div>
              )}
            </AnimatePresence>
            <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={1}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
              placeholder="Write a note — / for a card, reminder or expense" aria-label="Note"
              className="max-h-40 min-h-9 flex-1 resize-none bg-transparent px-1 py-2 text-[14px] outline-none [field-sizing:content] placeholder:text-muted-foreground" />
            <button onClick={send} disabled={!draft.trim()} aria-label="Send"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground transition-opacity disabled:opacity-30">
              <SendHorizontal className="h-4 w-4" aria-hidden />
            </button>
          </div>
          <p className="mt-1 hidden px-1 text-[10px] text-muted-foreground md:block"><Kbd>Enter</Kbd> send · <Kbd>⇧ Enter</Kbd> new line · <Kbd>↑</Kbd> edit last</p>
        </div>
      </div>
    </div>
  );
}

// ---- B: Capture-first -----------------------------------------------------------
function VariantB() {
  const { notes, post, pinned, setPinned, setCarded, loading } = useNotes();
  const [draft, setDraft] = useState("");
  const [filter, setFilter] = useState("all");
  const [sheet, setSheet] = useState<Note | null>(null);
  const press = useRef(0);
  if (loading) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  const counts = { all: notes.length, notes: notes.filter((n) => !n.link).length, replies: notes.filter((n) => n.reply_to).length, pinned: pinned.size };
  const shown = [...notes].reverse().filter((n) => filter === "all" || (filter === "notes" && !n.link) || (filter === "replies" && n.reply_to) || (filter === "pinned" && pinned.has(n.id)));
  const groups: { label: string; notes: Note[] }[] = [];
  for (const n of shown) {
    const l = dayLabel(new Date(n.posted_at));
    if (groups.at(-1)?.label === l) groups.at(-1)!.notes.push(n);
    else groups.push({ label: l, notes: [n] });
  }
  return (
    <div className="min-h-[calc(100dvh-7rem)]">
      <ProtoNote>B · composer first, newest first · filter chips count · long-press (touch) or right-click a note for its actions</ProtoNote>
      <div className="mx-auto max-w-[760px] px-4 pt-4 md:px-6">
        <div className="rounded-xl border border-border bg-popover p-3 focus-within:border-primary/60">
          <textarea value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="What's on your mind? Paste a link, drop a file, or type /"
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && draft.trim()) { post(draft.trim()); setDraft(""); } }}
            className="min-h-20 w-full resize-none bg-transparent text-[15px] leading-relaxed outline-none placeholder:text-muted-foreground" aria-label="Note" />
          <div className="flex items-center gap-1 text-muted-foreground">
            {[Paperclip, SquareKanban, BellRing, BanknoteArrowUp].map((I, i) => <button key={i} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-muted"><I className="h-4 w-4" aria-hidden /></button>)}
            <span className="ml-auto hidden font-mono text-[10px] md:inline">⌘ Enter</span>
            <button onClick={() => { if (draft.trim()) { post(draft.trim()); setDraft(""); } }} className="h-8 rounded-lg bg-primary px-3 text-[13px] font-medium text-primary-foreground">Post</button>
          </div>
        </div>
        <div className="mt-4 flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
          {Object.entries(counts).map(([k, v]) => (
            <button key={k} onClick={() => setFilter(k)} className={cn("inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12px] capitalize", filter === k ? "border-foreground/40 bg-muted text-foreground" : "border-border text-muted-foreground")}>
              {k} <span className="font-mono text-[10px]">{v}</span>
            </button>
          ))}
        </div>
        {groups.map((g) => (
          <section key={g.label} className="mt-5">
            <h2 className="mb-1 font-mono text-[10px] tracking-[0.18em] text-muted-foreground uppercase">{g.label}</h2>
            <ul className="divide-y divide-border border-y border-border">
              {g.notes.map((n) => (
                <li key={n.id}
                  onContextMenu={(e) => { e.preventDefault(); setSheet(n); }}
                  onPointerDown={(e) => { if (e.pointerType === "touch") press.current = window.setTimeout(() => setSheet(n), 400); }}
                  onPointerUp={() => clearTimeout(press.current)} onPointerCancel={() => clearTimeout(press.current)}
                  className="flex gap-3 py-2.5 text-[14px] leading-relaxed select-none md:select-auto">
                  <span className="line-clamp-3 min-w-0 flex-1">
                    {n.reply_to?.note && <span className="mr-1.5 text-[12px] text-muted-foreground">↳ {n.reply_to.note.text.slice(0, 24)}… ·</span>}
                    <Body n={n} />
                  </span>
                  {pinned.has(n.id) && <Pin className="mt-1 h-3.5 w-3.5 text-primary" aria-label="Pinned" />}
                  <span className="pt-0.5 font-mono text-[10px] text-muted-foreground tabular-nums">{time(n.posted_at)}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <AnimatePresence>
        {sheet && (
          <>
            <motion.div className="fixed inset-0 z-40 bg-background/60" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSheet(null)} />
            <motion.div drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }}
              onDragEnd={(_, i) => { if (i.offset.y > 80 || i.velocity.y > 400) setSheet(null); }}
              initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ duration: 0.4, ease: [0.32, 0.72, 0, 1] }}
              className="fixed inset-x-0 bottom-0 z-50 rounded-t-2xl border border-border bg-popover p-2 pb-[max(1rem,env(safe-area-inset-bottom))] md:inset-x-auto md:left-1/2 md:w-[420px] md:-translate-x-1/2 md:rounded-2xl md:bottom-6">
              <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-muted-foreground/30" />
              <p className="line-clamp-2 px-3 pb-2 text-[13px] text-muted-foreground">{sheet.text}</p>
              {[[Reply, "Reply", () => {}], [Pin, pinned.has(sheet.id) ? "Unpin" : "Pin", () => setPinned((s) => { const x = new Set(s); if (x.has(sheet.id)) x.delete(sheet.id); else x.add(sheet.id); return x; })], [SquareKanban, "Make it a card", () => setCarded((s) => new Set(s).add(sheet.id))], [Copy, "Copy text", () => navigator.clipboard?.writeText(sheet.text)]].map(([I, l, on]) => {
                const Icon = I as typeof Pin;
                return (
                  <button key={l as string} onClick={() => { (on as () => void)(); setSheet(null); }} className="flex h-12 w-full items-center gap-3 rounded-xl px-3 text-[15px] hover:bg-muted"><Icon className="h-4.5 w-4.5 text-muted-foreground" aria-hidden /> {l as string}</button>
                );
              })}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}

export function FeedPrototype({ variant }: { variant: string }) {
  return (
    <>
      {variant === "A" && <VariantA />}
      {variant === "B" && <VariantB />}
      <PrototypeSwitcher variants={FEED_VARIANTS} />
    </>
  );
}
