import type { PeriodBudgetResponse } from "@/types/api";

// Home's money tile (coregateway#238): the day's money as one figure and
// how much of it is left.

export interface DayMoney {
  over: boolean;
  // What is left to spend today, or how far over it is; never negative.
  amount: number;
  spent: number;
  // 0 (all spent) to 1 (none spent).
  share: number;
}

export function dayMoney(budget: Pick<PeriodBudgetResponse, "left" | "spent" | "safe_to_spend_per_day">): DayMoney {
  const left = Number(budget.left);
  const spent = Number(budget.spent);
  if (left < 0) return { over: true, amount: Math.ceil(-left), spent, share: 0 };
  // As the desktop's card has it: what is safe to spend today, when known.
  const amount = Math.max(0, Number(budget.safe_to_spend_per_day ?? left));
  const all = amount + Math.max(0, spent);
  return { over: false, amount, spent, share: all > 0 ? amount / all : 0 };
}

const WHOLE = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 0 });

// wholePeso is an amount with no centavos, for a small tile. Rounded down,
// so it never says there is more than there is.
export const wholePeso = (n: number) => WHOLE.format(Math.floor(n));

// figureSize fits a figure of this many characters across its tile, in cqw.
export const figureSize = (characters: number) => Math.min(26, Math.floor(1200 / Math.max(1, characters)) / 10);
