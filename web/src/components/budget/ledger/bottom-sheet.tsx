import type { ButtonHTMLAttributes } from "react";
import type { ReactNode } from "react";
import { useContext, useLayoutEffect, useRef, useState } from "react";
import { Drawer } from "vaul";
import { X } from "lucide-react";
import { motion } from "motion/react";
import { useBackCloses } from "@/hooks/use-back-closes";
import { cn } from "@/lib/utils";
import { CLOSE_THRESHOLD, SheetsCloseOnBack, useSheetClose, useSheetIsPhone } from "./use-sheet-close";

// BottomSheet slides up from the bottom on a phone, and on a wider screen is
// a dialog near the top. Its parts: a header that stays, a body that
// scrolls, a footer that stays.
//
// On a phone vaul supplies dismissal by drag: the whole card follows the
// finger (a scrolled body scrolls instead, until it is back at the top). On
// a wider screen (coregateway#227) there is nothing to drag: a Close button
// in the corner, Escape or a click outside closes it; it sits near the top
// so it never jumps as its content grows, grows in as it fades (app.css),
// and with a mouse its controls are pointer-sized (app.css).
export function BottomSheet({
  open,
  onOpenChange,
  title,
  description,
  header,
  footer,
  children,
  className,
  wide,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  header?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  // wide lays a desktop sheet out across, so it needs no scrolling; a full
  // form also keeps nearly the whole phone screen. "desktop" widens it only
  // from lg up (Today's sky, coregateway#228), a phone sheet as it was.
  wide?: boolean | "desktop";
}) {
  const phone = useSheetIsPhone();
  // A dismissal from the sheet itself (drag, Escape, a tap outside) plays
  // the exit, then reports the close.
  const dismiss = useSheetClose(() => onOpenChange(false));
  useBackCloses(useContext(SheetsCloseOnBack) && open && dismiss.open, dismiss.close);
  // A light tick when a drag crosses the point where letting go dismisses
  // (Android; other browsers have no vibrate and skip it).
  const past = useRef(false);
  const onDrag = (_: unknown, share: number) => {
    const now = share >= CLOSE_THRESHOLD;
    if (now && !past.current) navigator.vibrate?.(8);
    past.current = now;
  };

  return (
    <Drawer.Root
      open={open && dismiss.open}
      onOpenChange={(o) => (o ? onOpenChange(true) : dismiss.close())}
      closeThreshold={CLOSE_THRESHOLD}
      handleOnly={!phone}
      onDrag={onDrag}
      onRelease={() => (past.current = false)}
      shouldScaleBackground={false}
      noBodyStyles
      // vaul's keyboard handling shrinks the drawer to fit above an open
      // keyboard and, on mobile Firefox, never gives the height back when
      // it closes, leaving a half-height card. The sheet's own height and
      // scrolling body handle the keyboard instead.
      repositionInputs={false}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="bottom-sheet-overlay fixed inset-0 z-50 bg-black/80" />
        <Drawer.Content
          // No focus ring on the first button when a sheet opens; a field
          // that should take focus asks for it itself.
          onOpenAutoFocus={(e) => e.preventDefault()}
          className={cn(
            "bottom-sheet fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-3xl border-t border-border bg-popover p-0 shadow-lg outline-none",
            // From a tablet up it is a dialog near the top, centred across.
            "sm:inset-x-auto sm:top-[max(1.5rem,9dvh)] sm:bottom-auto sm:left-1/2 sm:max-h-[calc(100dvh-max(1.5rem,9dvh)-1.5rem)] sm:w-[480px] sm:-translate-x-1/2 sm:rounded-2xl sm:border sm:shadow-2xl sm:shadow-black/50",
            // A wide sheet is a full form: on a phone it keeps nearly the
            // whole screen, keyboard or not, so its chips are a tap away
            // rather than a scroll.
            wide === true && "max-sm:h-[92dvh] md:w-[min(720px,calc(100vw-3rem))]",
            wide && "lg:w-[min(960px,calc(100vw-4rem))]",
            className,
          )}
        >
          <Drawer.Title className="sr-only">{title}</Drawer.Title>
          <Drawer.Description className="sr-only">{description ?? title}</Drawer.Description>
          <div className={cn("flex flex-col gap-3 px-4 pt-2.5 pb-1.5 sm:pt-4 sm:pr-14", wide && "lg:px-6 lg:pr-14")}>
            {phone && <Drawer.Handle className="bottom-sheet-handle mx-auto" />}
            {header}
          </div>
          {!phone && (
            <button
              type="button"
              aria-label="Close"
              title="Close (Esc)"
              onClick={dismiss.close}
              className="absolute top-3 right-3 grid size-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          )}
          <div className={cn("fade-end flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-4 pt-1.5 pb-4", wide && "lg:px-6")}>{children}</div>
          {footer && <div className={cn("bottom-sheet-footer border-t border-border px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:pb-4", wide && "lg:px-6")}>{footer}</div>}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

// SheetColumns lays a sheet's body out two across from lg up, where there is
// room, and one under the other on a phone, in the same order. Use it with
// wide="desktop"; className can set the columns' shares.
export function SheetColumns({ left, right, className }: { left: ReactNode; right: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col gap-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8", className)}>
      <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-5 lg:empty:hidden">{left}</div>
      <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-5 lg:empty:hidden">{right}</div>
    </div>
  );
}

// Segmented is a row of choices where one is on.
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
  activeClass = "bg-foreground text-background",
  labels,
  className,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  activeClass?: string;
  labels?: Partial<Record<T, string>>;
  className?: string;
}) {
  // The fill glides with the choice; the text colour stays on the option.
  const fill = activeClass.split(" ").filter((c) => c.startsWith("bg-")).join(" ");
  const ink = activeClass.split(" ").filter((c) => !c.startsWith("bg-")).join(" ");
  // Where the chosen option sits within the row, measured there (not on
  // screen), and again whenever the row changes size.
  const row = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<{ x: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return;
    const measure = () => {
      const on = el.querySelector<HTMLElement>('[aria-checked="true"]');
      if (on) setSpot({ x: on.offsetLeft, width: on.offsetWidth });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [value]);
  return (
    <div ref={row} role="radiogroup" aria-label={label} className={cn("relative isolate flex rounded-xl bg-muted p-[3px]", className)}>
      {/* One fill for the group, slid across by x within the row: a
          shared-layout glide measures on screen, so when the sheet around
          it shifted as the choice changed what's below (Sun to Moon), it
          dipped on the way, a V (coregateway#226). */}
      {spot && (
        <motion.span
          aria-hidden
          className={cn("absolute top-[3px] bottom-[3px] left-0 -z-10 rounded-[10px]", fill)}
          initial={false}
          animate={{ x: spot.x, width: spot.width }}
          transition={{ type: "spring", bounce: 0.18, duration: 0.4 }}
        />
      )}
      {options.map((o) => (
        <button
          key={o}
          type="button"
          role="radio"
          aria-checked={o === value}
          onClick={() => onChange(o)}
          className={cn(
            "relative isolate min-h-9 flex-1 whitespace-nowrap rounded-[10px] px-2 text-sm transition-colors",
            o === value ? cn("font-semibold", ink) : "font-medium text-foreground/80 hover:text-foreground",
          )}
        >
          {labels?.[o] ?? o[0].toUpperCase() + o.slice(1)}
        </button>
      ))}
    </div>
  );
}

// Field is a labelled group in a sheet.
export function Field({ label, htmlFor, children, aside }: { label: string; htmlFor?: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="text-[13px] font-medium text-muted-foreground">
            {label}
          </label>
        ) : (
          <p className="text-[13px] font-medium text-muted-foreground">{label}</p>
        )}
        {aside}
      </div>
      {children}
    </div>
  );
}

export function Pill({
  on,
  onClick,
  children,
  className,
  ...rest
}: { on?: boolean; onClick?: () => void; children: ReactNode; className?: string } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick">) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm transition-[color,background-color,transform] duration-150 active:scale-95",
        on ? "bg-foreground font-semibold text-background" : "border border-foreground/15 font-medium text-foreground hover:bg-foreground/5",
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
