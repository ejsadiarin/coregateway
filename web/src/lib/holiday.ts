import { deviceSwitch } from "@/lib/device-switch";

// The holidays Home's sky dresses up for (coregateway#246). To add one, add
// an entry: when it is, what the sky does, and what Home says on its days.

export type Effect = "snow" | "fireworks";

export interface Holiday {
  id: string;
  // The first and last day, as MM-DD. It may run over the new year.
  from: string;
  to: string;
  effect: Effect;
  // Home's greeting on its own days, by MM-DD. Short: see sky.test.ts.
  greetings: Record<string, string>;
}

export const HOLIDAYS: Holiday[] = [
  {
    id: "christmas",
    from: "12-01",
    to: "12-30",
    effect: "snow",
    greetings: { "12-24": "It's Christmas Eve", "12-25": "Merry Christmas" },
  },
  {
    id: "new-year",
    from: "12-31",
    to: "01-01",
    effect: "fireworks",
    greetings: { "12-31": "Last day of the year", "01-01": "Happy New Year" },
  },
];

// holidayOf is the holiday a date falls in, if any.
export function holidayOf(date: string): Holiday | undefined {
  const day = date.slice(5);
  return HOLIDAYS.find(({ from, to }) => (from <= to ? day >= from && day <= to : day >= from || day <= to));
}

export const holidayGreeting = (date: string): string | undefined => holidayOf(date)?.greetings[date.slice(5)];

const effects = deviceSwitch("home:holidays-off");
export const useHolidayEffects = effects.use;
export const saveHolidayEffects = effects.save;
