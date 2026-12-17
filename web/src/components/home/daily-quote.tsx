import { useToday } from "@/hooks/use-today";
import { quoteOf, useQuotes } from "@/lib/quotes";

// DailyQuote is Core's reminder for the day, from the owner's own list
// (Settings → Home).
export function DailyQuote({ className }: { className?: string }) {
  const quote = quoteOf(useQuotes(), useToday());
  if (!quote) return null;
  return (
    <figure className={className}>
      <figcaption className="text-sm text-muted-foreground">Core reminds you</figcaption>
      <blockquote className="mt-1 max-w-[34ch] text-balance text-lg font-medium leading-snug tracking-tight">{quote}</blockquote>
    </figure>
  );
}
