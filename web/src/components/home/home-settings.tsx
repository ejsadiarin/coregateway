import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { saveBirthday, saveHolidayEffects, useBirthday, useHolidayEffects } from "@/lib/holiday";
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

// Settings → Home (coregateway#210): the weather's city, the daily line's page and the holidays.
export function HomeSettings() {
  const { current } = useCities();
  const festive = useHolidayEffects();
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
        <h3 className="text-sm font-medium">Core reminds you</h3>
        <p className="mb-3 mt-1 text-sm text-muted-foreground">One line a day on Home, from yours and the built-in ones.</p>
        <Button asChild variant="outline" className="min-h-11">
          <Link to="/dashboard/reminds-you">Add or edit lines</Link>
        </Button>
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
