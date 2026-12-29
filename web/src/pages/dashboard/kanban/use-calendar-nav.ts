import { useState } from "react";

import { addDays } from "@/lib/kanban-schedule";
import { monthGrid, shiftMonth, weekGrid } from "@/lib/reminder-calendar";
import { useWeekStart } from "@/lib/week-start";
import { readCalendarMode, saveCalendarMode, type CalendarMode } from "./board-logic";

const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const shortMonths = monthNames.map((m) => m.slice(0, 3));

const monthTitle = (month: string) => `${monthNames[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;

// weekTitle names a week by its first and last days: "7 – 13 Dec 2026",
// "30 Nov – 6 Dec 2026", "28 Dec 2026 – 3 Jan 2027".
function weekTitle(days: string[]): string {
  const [a, b] = [days[0], days[days.length - 1]];
  const day = (d: string) => Number(d.slice(8));
  const mon = (d: string) => shortMonths[Number(d.slice(5, 7)) - 1];
  if (a.slice(0, 4) !== b.slice(0, 4)) return `${day(a)} ${mon(a)} ${a.slice(0, 4)} – ${day(b)} ${mon(b)} ${b.slice(0, 4)}`;
  if (a.slice(0, 7) !== b.slice(0, 7)) return `${day(a)} ${mon(a)} – ${day(b)} ${mon(b)} ${b.slice(0, 4)}`;
  return `${day(a)} – ${day(b)} ${mon(b)} ${b.slice(0, 4)}`;
}

// useCalendarNav is where a calendar is: month or week, the chosen day,
// and the days on show. A week is always the chosen day's, and the month
// shown in week mode is the chosen day's too, so switching keeps the place.
export function useCalendarNav(today: string) {
  const [mode, setModeState] = useState<CalendarMode>(readCalendarMode);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelectedState] = useState(today);
  const start = useWeekStart();

  const setSelected = (day: string) => {
    setSelectedState(day);
    setMonth(day.slice(0, 7));
  };
  const goToMonth = (m: string) => {
    setMonth(m);
    setSelectedState(m === today.slice(0, 7) ? today : `${m}-01`);
  };
  const setMode = (m: CalendarMode) => {
    saveCalendarMode(m);
    setModeState(m);
    if (m === "week") setMonth(selected.slice(0, 7));
  };

  // pick chooses a day on show; one from the month beside it leaves the
  // month where it is.
  const pick = (day: string) => (mode === "month" ? setSelectedState(day) : setSelected(day));

  const grid = mode === "month" ? monthGrid(month, start) : weekGrid(selected, start);
  return {
    mode,
    setMode,
    selected,
    setSelected,
    pick,
    grid,
    // The days on show: a month's, or a week's. Its grid's first and last
    // weeks run into the months beside it (coregateway#298).
    first: grid[0],
    last: grid[grid.length - 1],
    // The month whose days are the page's own; null for a week, whose days
    // all are.
    month: mode === "month" ? month : null,
    monthAt: (dir: -1 | 1) => (mode === "month" ? shiftMonth(month, dir) : null),
    title: mode === "month" ? monthTitle(month) : weekTitle(grid),
    prev: () => (mode === "month" ? goToMonth(shiftMonth(month, -1)) : setSelected(addDays(selected, -7))),
    next: () => (mode === "month" ? goToMonth(shiftMonth(month, 1)) : setSelected(addDays(selected, 7))),
    goToday: () => setSelected(today),
    // The days of the page before (-1) or after (1) this one, which a swipe
    // shows beside it.
    gridAt: (dir: -1 | 1): string[] =>
      mode === "month" ? monthGrid(shiftMonth(month, dir), start) : weekGrid(addDays(selected, 7 * dir), start),
  };
}

export type CalendarNav = ReturnType<typeof useCalendarNav>;
