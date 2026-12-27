import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { saveBirthday, saveHolidayEffects, useBirthday, useHolidayEffects } from "@/lib/holiday";
import { linesOf, saveQuotes, saveTechniques, useQuotes, useTechniques } from "@/lib/quotes";
import { useCities } from "@/lib/weather";
import { SwitchRow } from "@/pages/dashboard/kanban/kanban-settings";
import { CityPicker } from "./city-picker";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const two = (n: number) => String(n).padStart(2, "0");
const daysIn = (month: number) => new Date(Date.UTC(2024, month, 0)).getUTCDate();

// Birthday picks a day and a month, kept on this device.
function Birthday() {
  const birthday = useBirthday();
  const [month, day] = birthday ? birthday.split("-").map(Number) : [0, 0];
  const set = (m: number, d: number) => saveBirthday(m === 0 ? null : `${two(m)}-${two(Math.min(Math.max(d, 1), daysIn(m)))}`);
  const field = "min-h-11 rounded-md border border-input bg-background px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50";
  return (
    <fieldset className="mt-5">
      <legend className="text-sm font-medium">Your birthday</legend>
      <p className="mt-1 text-sm text-muted-foreground">Home gets a cake and balloons that day. Kept on this device only.</p>
      <div className="mt-3 flex gap-2">
        <select aria-label="Month" value={month} onChange={(e) => set(Number(e.target.value), day)} className={field}>
          <option value={0} className="bg-popover">Not set</option>
          {MONTHS.map((name, i) => (
            <option key={name} value={i + 1} className="bg-popover">{name}</option>
          ))}
        </select>
        <select aria-label="Day" value={day} disabled={!birthday} onChange={(e) => set(month, Number(e.target.value))} className={field}>
          {!birthday && <option value={0}>Day</option>}
          {Array.from({ length: birthday ? daysIn(month) : 0 }, (_, i) => (
            <option key={i} value={i + 1} className="bg-popover">{i + 1}</option>
          ))}
        </select>
      </div>
    </fieldset>
  );
}

// Settings → Home (coregateway#210): the weather's city and the daily line.
export function HomeSettings() {
  const { current } = useCities();
  const quotes = useQuotes();
  const techniques = useTechniques();
  const festive = useHolidayEffects();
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
          Your own lines, one a line. Home shows a different one each day.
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
      <div className="max-w-xl">
        <SwitchRow id="techniques" label="Work techniques" on={techniques} onToggle={() => saveTechniques(!techniques)}>
          Mixes in ways to write, ask, push back and tell a story at work, with words to use, and habits of successful people.
        </SwitchRow>
      </div>
      <div className="max-w-xl">
        <SwitchRow id="holidays" label="Holiday effects" on={festive} onToggle={() => saveHolidayEffects(!festive)}>
          Dresses up the sky for Christmas, New Year, Valentine's, Halloween and your birthday.
        </SwitchRow>
        {festive && <Birthday />}
      </div>
    </div>
  );
}
