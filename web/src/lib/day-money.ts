import type { Outlook } from "@/lib/outlook";

// Home's money tile (coregateway#238): the day's money as one figure and
// how much of it is left.

export interface DayMoney {
  over: boolean;
  // What is left of today's budget, or how far over it is; never negative.
  amount: number;
  spent: number;
  // 0 (all spent) to 1 (none spent).
  share: number;
}

export function dayMoney({ budget, left, spent }: Pick<Outlook["today"], "budget" | "left" | "spent">): DayMoney {
  if (left < 0) return { over: true, amount: Math.ceil(-left), spent, share: 0 };
  return { over: false, amount: left, spent, share: budget > 0 ? Math.min(1, left / budget) : 0 };
}

const WHOLE = new Intl.NumberFormat("en-PH", { style: "currency", currency: "PHP", maximumFractionDigits: 0 });

// wholePeso is an amount with no centavos, for a small tile. Rounded down,
// so it never says there is more than there is.
export const wholePeso = (n: number) => WHOLE.format(Math.floor(n));

// figureSize fits a figure of this many characters across its tile, in cqw.
export const figureSize = (characters: number) => Math.min(26, Math.floor(1200 / Math.max(1, characters)) / 10);
