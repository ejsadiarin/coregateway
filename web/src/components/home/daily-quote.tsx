import { useToday } from "@/hooks/use-today";
import { reminderOf, useQuotes, useTechniques } from "@/lib/quotes";

// DailyQuote is Core's reminder for the day: a line from the owner's own
// list, or a work technique with the words to use (Settings → Home).
export function DailyQuote({ className }: { className?: string }) {
  const line = reminderOf(useQuotes(), useTechniques(), useToday());
  if (!line) return null;
  return (
    <figure className={className}>
      <figcaption className="text-sm text-muted-foreground">Core reminds you</figcaption>
      <blockquote className="mt-1 max-w-[34ch] text-balance text-lg font-medium leading-snug tracking-tight">{line.do}</blockquote>
      {(line.not || line.say) && (
        <dl className="mt-2.5 grid max-w-[48ch] grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 leading-snug">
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
      )}
    </figure>
  );
}
