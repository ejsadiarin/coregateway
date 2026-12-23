import { describe, expect, it } from "vitest";
import { dayMoney, figureSize, wholePeso } from "./day-money";

describe("dayMoney", () => {
  it("is what is left of the day's budget, and its share of it", () => {
    expect(dayMoney({ budget: 400, left: 300, spent: 100 })).toEqual({ over: false, amount: 300, spent: 100, share: 0.75 });
  });
  it("says how far over, with nothing left", () => {
    expect(dayMoney({ budget: 800, left: -120.4, spent: 920.4 })).toEqual({ over: true, amount: 121, spent: 920.4, share: 0 });
  });
  it("is empty rather than broken with no budget at all", () => {
    expect(dayMoney({ budget: 0, left: 0, spent: 0 }).share).toBe(0);
  });
});

describe("wholePeso", () => {
  it("rounds down and drops the centavos", () => {
    expect(wholePeso(1240.9)).toBe("₱1,240");
  });
});

describe("figureSize", () => {
  it("shrinks as the figure grows", () => {
    expect(figureSize(4)).toBe(26);
    expect(figureSize(8)).toBe(15);
  });
});
