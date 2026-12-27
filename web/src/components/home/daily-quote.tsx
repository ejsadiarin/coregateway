import { useState } from "react";
import { Plus } from "lucide-react";
import { useToday } from "@/hooks/use-today";
import { reminderOf, useQuotes, useTechniques } from "@/lib/quotes";
import { AddReminder } from "./add-reminder";

// DailyQuote is Core's reminder for the day: a line from the owner's own
// list, or a work technique with the words to use (Settings → Home). The +
// adds a line to the list.
export function DailyQuote({ className }: { className?: string }) {
  const line = reminderOf(useQuotes(), useTechniques(), useToday());
  const [adding, setAdding] = useState(false);
  if (!line) return null;
  return (
    <figure className={className}>
      <div className="flex items-center justify-between gap-3">
        <figcaption className="text-sm text-muted-foreground">Core reminds you</figcaption>
        <button
          type="button"
          aria-label="Add a reminder line"
          title="Add a line"
          onClick={() => setAdding(true)}
          className="-my-3 -mr-1.5 grid size-11 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <Plus className="size-4" aria-hidden />
        </button>
      </div>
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
      {adding && <AddReminder onClose={() => setAdding(false)} />}
    </figure>
  );
}
