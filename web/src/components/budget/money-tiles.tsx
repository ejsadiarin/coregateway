import type { ReactNode } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";

// The parts Money's two views are laid out from (coregateway#244): a row of
// things to do, then tiles of one figure each. A tile that can be tapped has
// a glyph in its corner; one that is only to be read has none.

const TILE = "relative flex min-w-0 flex-col rounded-xl border border-border bg-card p-3.5 text-left";
const TAPS = "outline-none transition-[scale,background-color] duration-150 hover:bg-muted/50 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-ring";
export const TILE_LABEL = "font-mono text-[10px] uppercase tracking-[0.1em] text-muted-foreground";

export interface Action {
  icon: LucideIcon;
  label: string;
  onClick?: () => void;
  to?: string;
  disabled?: boolean;
  title?: string;
}

// Actions is everything a view lets the owner do, in one row. The first is
// the one done most.
export function Actions({ items, className }: { items: Action[]; className?: string }) {
  return (
    <div role="group" aria-label="What you can do" className={cn("grid auto-cols-fr grid-flow-col gap-2 md:flex", className)}>
      {items.map(({ icon: Icon, label, onClick, to, disabled, title }, i) => {
        const look = cn(
          "flex min-h-18 flex-col items-center justify-center gap-1.5 rounded-xl border px-1 py-2 text-center text-xs font-medium leading-tight md:min-h-11 md:flex-row md:gap-2 md:px-4 md:text-sm",
          "outline-none transition-[scale,background-color] duration-150 active:scale-[0.97] focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40",
          i === 0 ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted/50",
        );
        const inside = (
          <>
            <Icon className={cn("size-5 shrink-0 md:size-4", i > 0 && "text-primary")} aria-hidden />
            {label}
          </>
        );
        return to ? (
          <Link key={label} to={to} className={look}>
            {inside}
          </Link>
        ) : (
          <button key={label} type="button" onClick={onClick} disabled={disabled} title={title} className={look}>
            {inside}
          </button>
        );
      })}
    </div>
  );
}

// Group is a named stretch of tiles.
export function Group({ id, title, icon: Icon, end, className, children }: { id?: string; title: string; icon: LucideIcon; end?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section id={id && `money-${id}`} aria-label={title} className={cn("min-w-0 scroll-mt-4", className)}>
      <div className="mb-2 flex min-h-7 items-center gap-2">
        <Icon className="size-4 text-primary" aria-hidden />
        <h2 className="flex-1 text-base font-semibold tracking-tight">{title}</h2>
        {end}
      </div>
      {children}
    </section>
  );
}

// Tiles is a grid two wide; a last tile left alone takes the whole row.
export const Tiles = ({ className, children }: { className?: string; children: ReactNode }) => (
  <div className={cn("grid grid-cols-2 gap-2 [&>*:last-child:nth-child(odd)]:col-span-2", className)}>{children}</div>
);

interface TileProps {
  icon?: LucideIcon;
  // The icon's colour, when it stands for something.
  colour?: string;
  label: string;
  value?: ReactNode;
  note?: ReactNode;
  big?: boolean;
  bad?: boolean;
  className?: string;
  // What a tap does, and the glyph that says so.
  onClick?: () => void;
  to?: string;
  corner?: LucideIcon;
  // The name a tap is read out by, when the tile's own words don't say.
  name?: string;
  children?: ReactNode;
}

export function Tile({ icon: Icon, colour, label, value, note, big, bad, className, onClick, to, corner: Corner = ChevronRight, name, children }: TileProps) {
  const taps = !!(onClick || to);
  const inside = (
    <>
      <span className="flex items-center gap-1.5">
        {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" style={{ color: colour }} aria-hidden />}
        <span className={cn("min-w-0 flex-1 truncate", TILE_LABEL)}>{label}</span>
        {taps && <Corner className="size-4 shrink-0 text-primary" aria-hidden />}
      </span>
      {value !== undefined && (
        <span className={cn("mt-2 block truncate font-semibold leading-tight tracking-tight tabular-nums", big ? "text-3xl" : "text-xl", bad && "text-destructive")}>{value}</span>
      )}
      {children}
      {note && <span className="mt-1 block text-xs leading-snug text-muted-foreground">{note}</span>}
    </>
  );
  if (to) {
    return (
      <Link to={to} aria-label={name} className={cn(TILE, TAPS, className)}>
        {inside}
      </Link>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} aria-label={name} className={cn(TILE, TAPS, className)}>
        {inside}
      </button>
    );
  }
  return <div className={cn(TILE, className)}>{inside}</div>;
}
