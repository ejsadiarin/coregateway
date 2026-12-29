import { useEffect, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from "react";
import { Command } from "cmdk";
import { Check } from "lucide-react";

import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

// A card's properties (coregateway#294, #296), the same in the card window
// and New card: one button each, an icon and its value, opening one kind of
// picker. In "rows" (the card window from md up) a button is a full-width
// line and says its name while unset; in "chips" (a phone, and New card) an
// unset one is only its icon on a phone.

export type PropLayout = "rows" | "chips";

export function PropButton({
  icon,
  label,
  value,
  layout,
  hotkey,
  className,
  ...props
}: Omit<ComponentProps<"button">, "value"> & {
  icon: ReactNode;
  // Its name, said to a screen reader and shown while it has no value.
  label: string;
  value?: ReactNode;
  layout: PropLayout;
  // The letter that opens it (Alt and it, from anywhere in the window).
  hotkey?: string;
}) {
  const set = value !== undefined && value !== null && value !== "";
  return (
    <button
      type="button"
      aria-label={label}
      title={hotkey ? `${label} (Alt+${hotkey})` : label}
      data-prop={hotkey}
      className={cn(
        // A chip is 36px, its reach 44px.
        "relative inline-flex min-h-9 max-w-full items-center gap-2 rounded-full border border-border px-3 py-1 text-left text-[13px] transition-colors after:absolute after:-inset-1 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 data-[state=open]:bg-muted md:min-h-8 md:after:hidden",
        !set && "border-dashed text-muted-foreground hover:text-foreground max-md:w-9 max-md:justify-center max-md:px-0",
        layout === "rows" && "md:w-full md:rounded-md md:border-transparent md:px-2",
        layout === "chips" && "md:text-xs",
        className,
      )}
      {...props}
    >
      <span className={cn("grid shrink-0 place-items-center [&>svg]:h-4 [&>svg]:w-4", set && "text-muted-foreground")} aria-hidden>
        {icon}
      </span>
      {set ? (
        <span className="min-w-0 truncate">{value}</span>
      ) : (
        <span className="truncate max-md:sr-only">{label}</span>
      )}
    </button>
  );
}

// PropPopover is a property's picker, anchored to its button (trigger). It
// opens inside the window the button is in, clear of what scrolls there.
export function PropPopover({
  trigger,
  children,
  open: openProp,
  onOpenChange,
  className,
  label,
  align = "start",
}: {
  trigger: ReactNode;
  // Its content, given a way to close it.
  children: (close: () => void) => ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  label: string;
  align?: "start" | "end";
}) {
  const [own, setOwn] = useState(false);
  const [box, setBox] = useState<HTMLElement | null>(null);
  const anchor = useRef<HTMLSpanElement>(null);
  const open = openProp ?? own;
  // Where the focus was before it opened: a letter opens it from the title,
  // and closing it goes back there; a click, to its button.
  const before = useRef<HTMLElement | null>(null);
  // Closed by a click elsewhere, the focus stays where that click put it.
  const clickedAway = useRef(false);
  const change = (o: boolean) => {
    if (o) {
      before.current = document.activeElement as HTMLElement | null;
      clickedAway.current = false;
    }
    setOwn(o);
    onOpenChange?.(o);
  };
  // Before it shows, so it never opens under the window first.
  if (open && !box && anchor.current) setBox(anchor.current.closest<HTMLElement>("[role=dialog]"));
  return (
    <Popover open={open} onOpenChange={change}>
      <span ref={anchor} className="contents">
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      </span>
      <PopoverContent
        container={box}
        align={align}
        aria-label={label}
        data-vaul-no-drag=""
        className={cn("w-64 p-1", className)}
        // A phone's keyboard stays down until a field is tapped.
        onOpenAutoFocus={(e) => {
          if (window.matchMedia("(pointer: coarse)").matches) {
            e.preventDefault();
            (e.currentTarget as HTMLElement | null)?.focus();
            return;
          }
          // A picker may say what takes the keys first.
          const first = (e.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>("[data-first]");
          if (!first) return;
          e.preventDefault();
          first.focus();
        }}
        onInteractOutside={() => (clickedAway.current = true)}
        onCloseAutoFocus={(e) => {
          // Another picker is open by now: taking the focus would shut it.
          if (document.activeElement?.closest("[data-radix-popper-content-wrapper]")) return e.preventDefault();
          if (clickedAway.current) return;
          const el = before.current;
          if (!el?.isConnected || el === document.body || !el.matches("input, textarea") || window.matchMedia("(pointer: coarse)").matches) return;
          e.preventDefault();
          el.focus();
        }}
      >
        {children(() => change(false))}
      </PopoverContent>
    </Popover>
  );
}

export interface PickItem {
  id: string;
  label: string;
  icon?: ReactNode;
  // A second, quiet line or note at the end.
  note?: ReactNode;
  on?: boolean;
}

// PickList is a picker's list: type to narrow it, arrows and Enter to pick.
// The search shows once there is enough to search.
export function PickList({
  items,
  onPick,
  label,
  loading,
  empty = "Nothing here yet.",
}: {
  items: PickItem[];
  onPick: (id: string) => void;
  label: string;
  loading?: boolean;
  empty?: ReactNode;
}) {
  const search = items.length > 7;
  const root = useRef<HTMLDivElement>(null);
  // Without a search field the list itself takes the keys.
  useEffect(() => {
    if (!search) root.current?.focus({ preventScroll: true });
  }, [search]);
  if (loading || items.length === 0) {
    return <p className="px-2 py-2 text-xs leading-relaxed text-muted-foreground">{loading ? "Loading…" : empty}</p>;
  }
  return (
    <Command ref={root} label={label} loop className="outline-none">
      {search && (
        <Command.Input
          autoFocus={!window.matchMedia("(pointer: coarse)").matches}
          placeholder={`${label}…`}
          className="mb-1 h-10 w-full border-b border-border bg-transparent px-2 text-base outline-none placeholder:text-muted-foreground md:h-8 md:text-[13px]"
        />
      )}
      <Command.List className="max-h-72 overflow-y-auto overscroll-contain">
        <Command.Empty className="px-2 py-2 text-xs text-muted-foreground">No match.</Command.Empty>
        {items.map((i) => (
          <Command.Item
            key={i.id}
            value={i.id}
            keywords={[i.label]}
            aria-checked={!!i.on}
            onSelect={() => onPick(i.id)}
            className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-md px-2 text-[13px] data-[selected=true]:bg-muted md:min-h-8"
          >
            {i.icon}
            <span className="min-w-0 flex-1 truncate">{i.label}</span>
            {i.note && <span className="shrink-0 text-[11px] text-muted-foreground">{i.note}</span>}
            {i.on && <Check className="h-3.5 w-3.5 shrink-0" aria-hidden />}
          </Command.Item>
        ))}
      </Command.List>
    </Command>
  );
}

// PickRow is one plain action in a picker.
export function PickRow({ icon, children, note, className, ...props }: ComponentProps<"button"> & { icon: ReactNode; note?: ReactNode }) {
  return (
    <button
      type="button"
      className={cn(
        "flex min-h-11 w-full items-center gap-2.5 rounded-md px-2 text-left text-[13px] hover:bg-muted focus-visible:bg-muted focus-visible:outline-none disabled:opacity-50 md:min-h-8",
        className,
      )}
      {...props}
    >
      <span className="shrink-0 text-muted-foreground [&>svg]:h-4 [&>svg]:w-4" aria-hidden>
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {note && <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">{note}</span>}
    </button>
  );
}

// usePropKeys opens a property by its letter: Alt and the letter from
// anywhere in the window (its title field too) or, with plain, the letter
// alone while no field has the focus. Only the window on top listens, and
// only while no picker is open.
export function usePropKeys(panel: RefObject<HTMLElement | null>, plain = false) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = panel.current;
      if (!el || e.ctrlKey || e.metaKey || e.shiftKey || !e.code.startsWith("Key")) return;
      if (document.querySelector("[data-radix-popper-content-wrapper]")) return;
      const windows = document.querySelectorAll("[data-card-window]");
      if (windows[windows.length - 1] !== el) return;
      const t = e.target as HTMLElement | null;
      const typing = !!t?.closest("input, textarea, select, [contenteditable=true]");
      if (!e.altKey && (!plain || typing)) return;
      const button = el.querySelector<HTMLButtonElement>(`[data-prop="${e.code.slice(3)}"]`);
      if (!button || button.disabled) return;
      e.preventDefault();
      button.click();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel, plain]);
}
