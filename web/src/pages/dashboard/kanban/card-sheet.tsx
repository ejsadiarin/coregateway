import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { Drawer } from "vaul";

import { CLOSE_THRESHOLD, useSheetIsPhone } from "@/components/budget/ledger/use-sheet-close";
import { cn } from "@/lib/utils";

// CardSheet is the sheet a card opens in, as the Budget's do
// (coregateway#161): across the bottom on a phone, swiped down to close;
// a card in the middle of a wider screen, dragged down by its handle. The
// card editor and the New card composer both open in it, so the two look
// the same. Callers close it through useSheetClose, so its exit plays.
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
  // A drag down, Escape or a tap outside.
  onDismiss: () => void;
  // Left out when the content names itself with its own DialogTitle.
  title?: string;
  description: string;
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
  // Its height: the editor keeps one, the composer fits its content.
  className?: string;
  children: ReactNode;
}) {
  const phone = useSheetIsPhone();
  // A light tick when a drag crosses the point where letting go closes it.
  const past = useRef(false);
  // What had focus before the sheet opened, to hand it back on close.
  const opener = useRef<HTMLElement | null>(null);
  if (open && !opener.current && typeof document !== "undefined") opener.current = document.activeElement as HTMLElement | null;
  if (!open && opener.current && !document.body.contains(opener.current)) opener.current = null;
  const onDrag = (_: unknown, share: number) => {
    const now = share >= CLOSE_THRESHOLD;
    if (now && !past.current) navigator.vibrate?.(8);
    past.current = now;
  };
  return (
    <Drawer.Root
      open={open}
      onOpenChange={(o) => !o && onDismiss()}
      closeThreshold={CLOSE_THRESHOLD}
      // On a wider screen only the handle drags, so text stays selectable.
      handleOnly={!phone}
      onDrag={onDrag}
      onRelease={() => (past.current = false)}
      shouldScaleBackground={false}
      noBodyStyles
      repositionInputs={false}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="bottom-sheet-overlay fixed inset-0 z-50 bg-black/80" />
        <Drawer.Content
          onOpenAutoFocus={(e) => e.preventDefault()}
          // Focus goes back to what opened the sheet without scrolling to
          // it: a Feed or board scrolled so the card sits at an edge stays
          // where it was.
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            opener.current?.focus({ preventScroll: true });
            opener.current = null;
          }}
          onKeyDown={onKeyDown}
          // A toast's Undo is for the card: taking it leaves the card open.
          onPointerDownOutside={(e) => {
            if ((e.target as HTMLElement | null)?.closest("[data-toasts]")) e.preventDefault();
          }}
          className={cn(
            "bottom-sheet fixed inset-x-0 bottom-0 z-50 flex flex-col rounded-t-3xl border-t border-border bg-popover shadow-lg outline-none",
            "sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-[min(720px,calc(100vw-3rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border",
            className,
          )}
        >
          {title && <Drawer.Title className="sr-only">{title}</Drawer.Title>}
          <Drawer.Description className="sr-only">{description}</Drawer.Description>
          {/* Only a phone drags the sheet; a wider screen closes it with Esc
              or a click outside, so it shows no handle. */}
          {phone ? <Drawer.Handle className="bottom-sheet-handle mx-auto mt-2.5 mb-1 shrink-0" /> : <span className="h-2 shrink-0" />}
          {children}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
