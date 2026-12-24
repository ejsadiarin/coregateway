import { deviceSwitch, deviceValue } from "@/lib/device-switch";

// The holidays Home's sky dresses up for (coregateway#246, #248). To add
// one, add an entry: when it is, what the sky does, and what Home says on
// its days. The effects are drawn in components/home/sky-effects.ts.

export type Effect = "snow" | "fireworks" | "hearts" | "spooky" | "birthday";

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
  {
    id: "valentines",
    from: "02-10",
    to: "02-14",
    effect: "hearts",
    greetings: { "02-14": "Happy Valentine's Day" },
  },
  {
    id: "halloween",
    from: "10-25",
    to: "10-31",
    effect: "spooky",
    greetings: { "10-31": "Happy Halloween" },
  },
];

export const BIRTHDAY_GREETING = "Happy birthday";

const leap = (year: number) => new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;

// isBirthday says date is the birthday (MM-DD). One on 29 February is kept
// on the 28th in the years without it.
export function isBirthday(date: string, birthday: string | null): boolean {
  if (!birthday) return false;
  const day = date.slice(5);
  return day === birthday || (birthday === "02-29" && day === "02-28" && !leap(Number(date.slice(0, 4))));
}

// holidayOf is the holiday a date falls in, if any. A birthday comes before
// the others.
export function holidayOf(date: string, birthday: string | null = null): Holiday | undefined {
  const day = date.slice(5);
  if (isBirthday(date, birthday)) {
    return { id: "birthday", from: day, to: day, effect: "birthday", greetings: { [day]: BIRTHDAY_GREETING } };
  }
  return HOLIDAYS.find(({ from, to }) => (from <= to ? day >= from && day <= to : day >= from || day <= to));
}

export const holidayGreeting = (date: string, birthday: string | null = null): string | undefined =>
  holidayOf(date, birthday)?.greetings[date.slice(5)];

const effects = deviceSwitch("home:holidays-off");
export const useHolidayEffects = effects.use;
export const saveHolidayEffects = effects.save;

// The birthday stays on this device, as MM-DD, with no year.
const birthday = deviceValue("home:birthday");
export const saveBirthday = birthday.save;
export function useBirthday(): string | null {
  const value = birthday.use();
  return value && /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value) ? value : null;
}
