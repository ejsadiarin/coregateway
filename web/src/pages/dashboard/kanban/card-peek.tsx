import { useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ArrowUpRight, Eye } from "lucide-react";
import { Drawer } from "vaul";

import { BottomSheet } from "@/components/budget/ledger/bottom-sheet";
import { useSheetIsPhone } from "@/components/budget/ledger/use-sheet-close";

import { NoteMarkdown } from "@/components/markdown/note-markdown";
import { statusLabel } from "@/lib/kanban-columns";
import { carriedOver } from "@/lib/weeks";
import type { KanbanCard } from "@/types/kanban";
import type { DueLabel } from "./board-logic";
import { CardChips, StatusIcon } from "./kanban-ui";
import { Kbd } from "@/components/ui/kbd";

// Peek: a card's light, read-only preview over the board, as in a modern
// tracker. Space on a focused card or a double tap opens it; Space, Escape
// or a tap outside closes it; Enter or Open opens the card itself. On a
// phone it is the Budget's bottom sheet, dragged down to close; on wider
// screens a panel by the right edge.

const coarse = () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

// useCardTap turns a card's clicks into what they mean: a tap opens it, a
// double tap peeks, Shift+click selects. A tap waits a moment for the
// second one only on touch, when peeking is on; a mouse click and Enter open at once.
export function useCardTap({
  id,
  onOpen,
  onPeek,
  onToggleSelect,
}: {
  id: string;
  onOpen: (id: string) => void;
  onPeek?: (id: string) => void;
  onToggleSelect?: (id: string) => void;
}) {
  const last = useRef(0);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const onClick = (e: React.MouseEvent) => {
    if (e.shiftKey && onToggleSelect) {
      onToggleSelect(id);
      return;
    }
    // detail 0: a click made by the keyboard (Enter). With a mouse a click
    // opens at once (Space peeks); only touch waits for a second tap.
    if (!onPeek || e.detail === 0 || !coarse()) {
      onOpen(id);
      return;
    }
    const now = performance.now();
    if (now - last.current < 320) {
      window.clearTimeout(timer.current);
      last.current = 0;
      onPeek(id);
      return;
    }
    last.current = now;
    timer.current = window.setTimeout(() => onOpen(id), 240);
  };
  // Space peeks and x selects the focused card; the rest is the caller's.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.altKey || e.metaKey || e.ctrlKey) return false;
    if (e.key === " " && onPeek) {
      e.preventDefault();
      onPeek(id);
      return true;
    }
    if (e.key === "x" && onToggleSelect) {
      e.preventDefault();
      onToggleSelect(id);
      return true;
    }
    return false;
  };
  return { onClick, onKeyDown };
}

export function CardPeek({
  card,
  due,
  onOpen,
  onClose,
}: {
  card: KanbanCard | null;
  due: DueLabel | null;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const reduce = useReducedMotion();
  const phone = useSheetIsPhone();
  useEffect(() => {
    // On a phone the sheet hears Escape itself, and plays its exit.
    if (!card || phone) return;
    const onKey = (e: KeyboardEvent) => {
      // The Space that opened the peek is still on its way up: the card
      // handled it already.
      if (e.defaultPrevented) return;
      if (e.key === "Escape" || e.key === " ") {
        e.preventDefault();
        onClose();
      } else if (e.key === "Enter") {
        e.preventDefault();
        onOpen(card.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [card, onClose, onOpen, phone]);

  // A phone gets the Budget's bottom sheet: it follows the finger down,
  // keeps the pull from refreshing the page, and sits over the nav.
  if (phone) {
    return card ? (
      <BottomSheet
        key={card.id}
        open
        onOpenChange={(o) => !o && onClose()}
        title={`Peek: ${card.title}`}
        header={<PeekHeading />}
        footer={
          <PeekActions
            close={
              <Drawer.Close asChild>
                <button type="button" className={closeClass}>
                  Close
                </button>
              </Drawer.Close>
            }
            onOpen={() => onOpen(card.id)}
          />
        }
      >
        <PeekBody card={card} due={due} />
      </BottomSheet>
    ) : null;
  }

  return (
    <AnimatePresence>
      {card && (
        <>
          <motion.div
            key="peek-scrim"
            aria-hidden
            className="fixed inset-0 z-50 bg-transparent"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onClick={onClose}
          />
          <motion.aside
            key="peek"
            role="dialog"
            aria-label={`Peek: ${card.title}`}
            initial={reduce ? { opacity: 0 } : { opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, x: 16, transition: { duration: 0.15 } }}
            transition={{ duration: 0.22, ease: [0.2, 0, 0, 1] }}
            className="fixed top-20 right-6 z-50 flex max-h-[calc(100dvh-7rem)] w-[400px] max-w-[calc(100vw-3rem)] flex-col rounded-xl border border-border bg-popover shadow-2xl"
          >
            <div className="px-4 pt-3">
              <PeekHeading keys />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-3 pt-2">
              <PeekBody card={card} due={due} />
            </div>
            <div className="border-t border-border px-3 py-2">
              <PeekActions
                close={
                  <button type="button" onClick={onClose} className={closeClass}>
                    Close
                  </button>
                }
                onOpen={() => onOpen(card.id)}
              />
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}

const closeClass = "h-11 rounded-lg px-3 text-[13px] text-muted-foreground hover:bg-muted hover:text-foreground md:h-8";

function PeekHeading({ keys }: { keys?: boolean }) {
  return (
    <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
      <Eye className="h-3.5 w-3.5" aria-hidden />
      Peek
      {keys && (
        <span className="ml-auto flex items-center gap-1 normal-case tracking-normal">
          <Kbd>Space</Kbd> close
        </span>
      )}
    </div>
  );
}

function PeekBody({ card, due }: { card: KanbanCard; due: DueLabel | null }) {
  const subtasks = card.subtasks ?? [];
  const done = subtasks.filter((s) => s.status === "done").length;
  return (
    <div>
      <div className="flex items-start gap-2">
        <StatusIcon status={card.status} className="mt-[3px]" />
        <h2 className="min-w-0 break-words text-[15px] font-semibold leading-snug">{card.title}</h2>
      </div>
      <p className="mt-0.5 pl-[22px] text-[11px] text-muted-foreground">{statusLabel[card.status]}</p>
      <CardChips card={card} due={due} carried={carriedOver(card)} className="mt-2 pl-[22px]" />
      {card.description.trim() && (
        <NoteMarkdown text={card.description} className="mt-3 text-[13px] leading-relaxed text-foreground/90" />
      )}
      {subtasks.length > 0 && (
        <section className="mt-3 border-t border-border pt-2">
          <h3 className="mb-1 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Subtasks {done}/{subtasks.length}
          </h3>
          <ul className="space-y-1">
            {subtasks.map((s) => (
              <li key={s.id} className="flex items-center gap-2 text-[13px]">
                <StatusIcon status={s.status} />
                <span className={s.status === "done" ? "text-muted-foreground line-through" : undefined}>{s.title}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function PeekActions({ close, onOpen }: { close: React.ReactNode; onOpen: () => void }) {
  return (
    <div className="flex items-center justify-end gap-2">
      {close}
      <button
        type="button"
        onClick={onOpen}
        className="inline-flex h-11 items-center gap-1.5 rounded-lg bg-muted px-3 text-[13px] font-medium hover:bg-muted/70 md:h-8"
      >
        Open <ArrowUpRight className="h-3.5 w-3.5" aria-hidden /> <Kbd>↵</Kbd>
      </button>
    </div>
  );
}
