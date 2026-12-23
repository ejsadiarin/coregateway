import { apiBaseUrl, ApiError } from "@/lib/api";
import type { WeekStart } from "@/lib/week-start";

// The outlook (coregateway#242): what corefinance makes of the owner's
// history for the days ahead. Amounts are PHP numbers. How each is worked
// out is in corefinance's README, "Outlook".

export interface Range {
  low: number;
  mid: number;
  high: number;
}

export interface Split {
  everyday: number;
  savings: number;
  invest: number;
  fun: number;
}

export interface Salary extends Split {
  income_id: string;
  date: string;
  description: string;
  amount: number;
  key: string;
}

export interface TripExpense {
  id: string;
  date: string;
  description: string;
  amount: number;
  included: boolean;
}

export interface Trip {
  id: string;
  name: string;
  start_date: string;
  end_date: string;
  state: "ahead" | "on" | "over";
  budget: number;
  spent: number;
  left: number;
  per_day: number;
  left_day: number;
  expenses: TripExpense[];
}

export interface Person {
  name: string;
  total: number;
  since: string;
  key: string;
  items: { expense_id: string; date: string; description: string; amount: number }[];
}

export type NudgeKind = "negative" | "low" | "trip_over" | "trip_near" | "fast" | "salary" | "owed";

export interface Nudge {
  key: string;
  kind: NudgeKind;
  title: string;
  body: string;
  urgent: boolean;
  trip_id?: string;
}

export interface Outlook {
  date: string;
  money: {
    on_hand: number;
    savings: number;
    investments: number;
    bills: number;
    trips: number;
    spendable: number;
    free: number;
    lasts_days: number | null;
  };
  today: {
    budget: number;
    spent: number;
    left: number;
    basis: "usual" | "money" | "new";
    usual_day: number | null;
    week_budget: number;
    week_spent: number;
    week_left: number;
    week_ends: string;
  };
  forecast: {
    next_7_days: Range | null;
    month: Range | null;
    month_spent: number;
    month_ends: string;
    month_end_money: Range | null;
    allowance_week: number;
  };
  habits: {
    typical_month: number | null;
    weekdays: number[];
    categories: { name: string; last_30_days: number; usual_30_days: number }[];
  };
  plan: {
    savings: number;
    investments: number;
    split: Split;
    recommended: Split;
    custom: boolean;
    cushion_months: number | null;
    salary: Salary | null;
  };
  trips: Trip[];
  owed: Person[];
  nudges: Nudge[];
  needs_plan: boolean;
}

const budget = `${apiBaseUrl}/api/budget`;

async function send(method: string, path: string, body?: unknown): Promise<void> {
  const res = await fetch(path, {
    method,
    credentials: "include",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.ok) return;
  const said = await res.json().catch(() => null);
  throw new ApiError(res.status, typeof said?.error === "string" ? said.error : "");
}

export async function fetchOutlook(weekStart: WeekStart): Promise<Outlook> {
  const res = await fetch(`${budget}/outlook?week_start=${weekStart === 1 ? "monday" : "sunday"}`, { credentials: "include" });
  if (!res.ok) throw new ApiError(res.status, "");
  return res.json();
}

export interface TripInput {
  name: string;
  start_date: string;
  end_date: string;
  budget: number;
}

export const savePlan = (p: { savings: number; investments: number; split: Split | null }) => send("PUT", `${budget}/plan`, p);
export const moveSalary = (p: { income_id: string; savings: number; investments: number }) => send("POST", `${budget}/plan/salary`, p);
export const dismissNudge = (key: string) => send("POST", `${budget}/nudges/dismiss`, { key });
export const createTrip = (t: TripInput) => send("POST", `${budget}/trips`, t);
export const updateTrip = (id: string, t: TripInput) => send("PUT", `${budget}/trips/${id}`, t);
export const deleteTrip = (id: string) => send("DELETE", `${budget}/trips/${id}`);
export const setTripExpense = (trip: string, expense: string, included: boolean) => send("PUT", `${budget}/trips/${trip}/expenses/${expense}`, { included });

// tellNudge has coreban keep a nudge as a message and push it to the
// owner's phone, once per key whichever device tells it.
export const tellNudge = ({ key, title, body, urgent }: Nudge) => send("POST", `${apiBaseUrl}/api/coreban/messages/money`, { key, title, body, urgent });

// without is the outlook once a nudge, or a person's reminder, is dismissed.
export function without(o: Outlook, key: string): Outlook {
  return {
    ...o,
    nudges: o.nudges.filter((n) => n.key !== key),
    owed: o.owed.filter((p) => p.key !== key),
    plan: o.plan.salary?.key === key ? { ...o.plan, salary: null } : o.plan,
  };
}

// movers are the categories furthest from their usual month, up or down.
export function movers(categories: Outlook["habits"]["categories"], most = 4) {
  return categories
    .map((c) => ({ ...c, change: c.last_30_days - c.usual_30_days }))
    .filter((c) => Math.abs(c.change) >= 100)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, most);
}

// owedText is a message to send someone about what they owe.
export function owedText(p: Person, peso: (n: number) => string, day: (date: string) => string): string {
  const lines = p.items.map((i) => `- ${i.description}, ${day(i.date)}: ${peso(i.amount)}`);
  return `Hi ${p.name}! A friendly reminder of what's still open between us:\n${lines.join("\n")}\nTotal: ${peso(p.total)}. Thank you!`;
}
