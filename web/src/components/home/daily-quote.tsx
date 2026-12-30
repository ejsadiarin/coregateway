import { type MouseEvent, useState } from "react";
import { Plus, RefreshCw } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useIsPhone } from "@/hooks/use-is-phone";
import { useToday } from "@/hooks/use-today";
import { growPage } from "@/lib/grow-page";
import { useReminder } from "@/lib/quotes";
import type { Technique } from "@/lib/techniques";
import { cn } from "@/lib/utils";

const PAGE = "/dashboard/reminds-you";
const LINK = "inline-flex min-h-11 items-center rounded-md text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

// DailyQuote is Core's reminder for the day: a line of the owner's own, or a
// built-in one with the words to use. Refresh shows another for the rest of
// the day; + and All open its page, which on a phone grows out of the tile.
export function DailyQuote({ className }: { className?: string }) {
  const { line, another } = useReminder(useToday());
  const phone = useIsPhone();
  const navigate = useNavigate();
  const open = (to: string) => (e: MouseEvent<HTMLAnchorElement>) => {
    const tile = e.currentTarget.closest("figure");
    if (!phone || !tile || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    growPage(tile, () => void navigate(to));
  };
  return (
    <figure className={className}>
      <div className="-my-2.5 flex items-center gap-1">
        <figcaption className="flex-1 text-sm text-muted-foreground">Core reminds you</figcaption>
        {another && <AnotherLine onClick={another} className="-mr-1" />}
        <Link to={`${PAGE}#add`} onClick={open(`${PAGE}#add`)} aria-label="Add a reminder line" className={cn(LINK, "w-11 justify-center text-muted-foreground hover:text-foreground")}>
          <Plus className="size-4" aria-hidden />
        </Link>
        <Link to={PAGE} onClick={open(PAGE)} aria-label="All reminder lines" className={cn(LINK, "-mr-2 px-2 font-medium text-primary")}>
          All
        </Link>
      </div>
      {line ? (
        // A new key a line, so a new one fades in.
        <div key={line.do} aria-live="polite" className="animate-in fade-in duration-200 motion-reduce:animate-none">
          <blockquote className="mt-1 max-w-[34ch] text-balance text-lg font-medium leading-snug tracking-tight">{line.do}</blockquote>
          <WordsToUse line={line} className="mt-2.5" />
        </div>
      ) : (
        <p className="mt-1 text-muted-foreground">No lines yet. Add one to see it here.</p>
      )}
    </figure>
  );
}

// AnotherLine asks for a different line. Its arrows turn once a tap.
export function AnotherLine({ onClick, className }: { onClick: () => void; className?: string }) {
  const [turns, setTurns] = useState(0);
  return (
    <button
      type="button"
      aria-label="Show another reminder"
      onClick={() => {
        setTurns(turns + 1);
        onClick();
      }}
      className={cn(LINK, "press-self w-11 justify-center text-muted-foreground hover:text-foreground", className)}
    >
      <RefreshCw className="size-4 transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `rotate(${turns * 180}deg)` }} aria-hidden />
    </button>
  );
}

// WordsToUse is what a line replaces, and what to say in its place.
export function WordsToUse({ line, className }: { line: Technique; className?: string }) {
  if (!line.not && !line.say) return null;
  return (
    <dl className={cn("grid max-w-[48ch] grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 leading-snug", className)}>
      {line.not && (
        <>
          <dt className="text-muted-foreground">Not</dt>
          <dd className="text-muted-foreground">“{line.not}”</dd>
        </>
      )}
      {line.say && (
        <>
          <dt className="text-muted-foreground">Try</dt>
          <dd>“{line.say}”</dd>
        </>
      )}
    </dl>
  );
}
