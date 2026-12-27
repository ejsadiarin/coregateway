import type { MouseEvent } from "react";
import { Plus } from "lucide-react";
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
// built-in one with the words to use. + and All open its page, which on a
// phone grows out of the tile.
export function DailyQuote({ className }: { className?: string }) {
  const line = useReminder(useToday());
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
        <Link to={`${PAGE}#add`} onClick={open(`${PAGE}#add`)} aria-label="Add a reminder line" className={cn(LINK, "w-11 justify-center text-muted-foreground hover:text-foreground")}>
          <Plus className="size-4" aria-hidden />
        </Link>
        <Link to={PAGE} onClick={open(PAGE)} aria-label="All reminder lines" className={cn(LINK, "-mr-2 px-2 font-medium text-primary")}>
          All
        </Link>
      </div>
      {line ? (
        <>
          <blockquote className="mt-1 max-w-[34ch] text-balance text-lg font-medium leading-snug tracking-tight">{line.do}</blockquote>
          <WordsToUse line={line} className="mt-2.5" />
        </>
      ) : (
        <p className="mt-1 text-muted-foreground">No lines yet. Add one to see it here.</p>
      )}
    </figure>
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
