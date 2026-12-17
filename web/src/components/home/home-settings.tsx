import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { linesOf, saveQuotes, useQuotes } from "@/lib/quotes";
import { useCities } from "@/lib/weather";
import { CityPicker } from "./city-picker";

// Settings → Home (coregateway#210): the weather's city and the daily line.
export function HomeSettings() {
  const { current } = useCities();
  const quotes = useQuotes();
  const [text, setText] = useState(() => quotes.join("\n"));
  const changed = linesOf(text).join("\n") !== quotes.join("\n");
  return (
    <div className="space-y-8">
      <div className="max-w-xl">
        <h3 className="text-sm font-medium">City</h3>
        <p className="mb-3 mt-1 text-sm text-muted-foreground">
          {current ? `The sky shows the weather in ${current.name}.` : "With no city, the sky shows the time of day alone."}
        </p>
        <CityPicker />
      </div>
      <div className="max-w-xl">
        <label htmlFor="quotes" className="text-sm font-medium">
          Core reminds you
        </label>
        <p id="quotes-hint" className="mt-1 text-sm text-muted-foreground">
          One a line. Home shows a different one each day.
        </p>
        <Textarea
          id="quotes"
          aria-describedby="quotes-hint"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={6}
          className="mt-3 text-base leading-relaxed"
        />
        <Button className="mt-3 min-h-11" disabled={!changed} onClick={() => saveQuotes(text)}>
          {changed ? "Save lines" : "Saved"}
        </Button>
      </div>
    </div>
  );
}
