import { useEffect, useRef, useState, type Ref, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import * as Dialog from "@radix-ui/react-dialog";

import { useSwipeDown } from "@/hooks/use-swipe-down";
import { cn } from "@/lib/utils";

// CardSheet is the window a card opens in. The card editor, New card and a
// phone's calendar event all open in it, so they look the same. It is a
// plain pop-up: on a phone it floats in the middle, with room all round to
// tap it away, and a swipe down closes it too. It pops in and fades out
// (app.css, card-window), and on its way out it takes no touches: the next
// card can be tapped right through it. Callers close it through useSheetClose
// with CARD_EXIT.

// How long the window takes to leave, as in app.css.
export const CARD_EXIT = 150;

// How many windows are open. One that takes another's place (a subtask from
// its card) finds the page dimmed already, and doesn't dim it afresh.
let showing = 0;

export function CardSheet({
  open,
  onDismiss,
  title,
  description,
  onKeyDown,
  className,
  children,
}: {
  open: boolean;
  // Escape, a tap outside or a swipe down.
  onDismiss: () => void;
  // Left out when the content names itself with its own DialogTitle.
  title?: string;
  description: string;
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
  // Its size and place from sm up.
  className?: string;
  children: ReactNode;
}) {
  // What had focus before the window opened, to hand it back on close.
  const opener = useRef<HTMLElement | null>(null);
  if (open && !opener.current && typeof document !== "undefined") opener.current = document.activeElement as HTMLElement | null;
  if (!open && opener.current && !document.body.contains(opener.current)) opener.current = null;
  const box = useRef<HTMLDivElement>(null);
  const [dimmed] = useState(() => showing > 0);
  useEffect(() => {
    if (!open) return;
    showing++;
    return () => void showing--;
  }, [open]);
  return (
    // Not Radix's modal: that locks the page by restyling and hiding all of
    // it, twice per card, which was half the time a card took to open on a
    // phone. The dimmed layer covers the page instead, Tab stays in the
    // window, and aria-modal tells a screen reader.
    <Dialog.Root modal={false} open={open} onOpenChange={(o) => !o && onDismiss()}>
      <Dialog.Portal>
        <Dim open={open} dimmed={dimmed} onTap={onDismiss} />
        <Dialog.Content
          ref={box}
          // The window itself takes the focus, not its first field: that
          // would bring up a phone's keyboard.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement | null)?.focus({ preventScroll: true });
          }}
          // Focus goes back to what opened the window without scrolling to
          // it: a Feed or board scrolled so the card sits at an edge stays
          // where it was.
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            // Not from a card opened meanwhile.
            if (opener.current && !document.querySelector("[data-card-window]")) focusQuietly(opener.current);
            opener.current = null;
          }}
          onKeyDown={onKeyDown}
          aria-modal
          // The dimmed layer closes it. Anything over that, such as a
          // toast's Undo for the card, leaves it open.
          onInteractOutside={(e) => e.preventDefault()}
          className={cn(
            // bottom-sheet: how its buttons press and size to a mouse (app.css).
            "card-window bottom-sheet fixed z-50 flex flex-col border border-border bg-popover pt-1 shadow-lg outline-none",
            "left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2",
            // A phone's floats in the middle; a keyboard shrinks the screen
            // it is in the middle of, so it moves up above it.
            "max-sm:max-h-[80dvh] max-sm:w-[calc(100vw-2rem)] max-sm:rounded-2xl max-sm:shadow-2xl",
            "sm:w-[min(720px,calc(100vw-3rem))] sm:rounded-3xl sm:pt-2",
            className,
          )}
        >
          <SwipeAway box={box} onClose={onDismiss} />
          {title && <Dialog.Title className="sr-only">{title}</Dialog.Title>}
          <Dialog.Description className="sr-only">{description}</Dialog.Description>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// Dim covers the page behind the window; a tap on it closes the window. A
// finger that slips makes no click, and the window seemed stuck, so lifting
// it closes too. Its moves are held back, or the browser takes a quick slip
// for a flick and swallows the next tap; so is the click that follows, which
// would land on the page.
function Dim({ open, dimmed, onTap, ref: outer }: { open: boolean; dimmed: boolean; onTap: () => void; ref?: Ref<HTMLDivElement> }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    const hold = (e: TouchEvent) => e.cancelable && e.preventDefault();
    el?.addEventListener("touchmove", hold, { passive: false });
    return () => el?.removeEventListener("touchmove", hold);
  }, []);
  return (
    <div
      // The dialog's own ref too: it waits for the fade before removing this.
      ref={(el) => {
        ref.current = el;
        if (typeof outer === "function") outer(el);
        else if (outer) outer.current = el;
      }}
      aria-hidden
      data-state={open ? "open" : "closed"}
      data-dimmed={dimmed || undefined}
      className="card-dim fixed inset-0 z-50 touch-none bg-black/80"
      onClick={onTap}
      onTouchEnd={(e) => {
        if (e.cancelable) e.preventDefault();
        onTap();
      }}
    />
  );
}

// SwipeAway lets a finger pull the window down to close it, and shows a
// phone that it can. The window follows the finger, fading, and springs back
// when let go too soon. It draws straight on the element, so nothing in the
// card renders again. It is inside the window for its box to be there.
function SwipeAway({ box, onClose }: { box: RefObject<HTMLDivElement | null>; onClose: () => void }) {
  const place = (distance: number, glide: boolean) => {
    const el = box.current;
    if (!el) return;
    el.style.transition = glide ? "transform 160ms ease-out, opacity 160ms ease-out" : "none";
    el.style.transform = distance ? `translateY(${distance}px)` : "";
    el.style.opacity = distance ? String(Math.max(0.35, 1 - distance / 400)) : "";
    // Let go, it leaves from where it was pulled to, downwards.
    el.style.setProperty("--pulled", `${distance}px`);
    el.toggleAttribute("data-pulled", distance > 0);
  };
  useSwipeDown(box, true, {
    move: (distance) => place(distance, false),
    end: (closes) => (closes ? onClose() : place(0, !window.matchMedia("(prefers-reduced-motion: reduce)").matches)),
  });
  return <span aria-hidden className="mx-auto mt-1 h-1 w-10 shrink-0 rounded-full bg-foreground/25 sm:hidden" />;
}

// focusQuietly hands the focus back to a card. After a tap it goes without
// the outline (app.css, data-quiet), which is there for a keyboard: any key,
// or leaving the card, brings it back.
function focusQuietly(el: HTMLElement) {
  if (window.matchMedia("(pointer: coarse)").matches) {
    el.dataset.quiet = "";
    const loud = () => {
      delete el.dataset.quiet;
      el.removeEventListener("blur", loud);
      el.removeEventListener("keydown", loud);
    };
    el.addEventListener("blur", loud);
    el.addEventListener("keydown", loud);
  }
  el.focus({ preventScroll: true });
}
