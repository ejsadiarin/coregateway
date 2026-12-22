import { describe, expect, it } from "vitest";
import { dayMoney, figureSize, wholePeso } from "./day-money";

describe("dayMoney", () => {
  it("is what is safe to spend, and its share of the day", () => {
    expect(dayMoney({ left: 900, spent: 100, safe_to_spend_per_day: 300 })).toEqual({ over: false, amount: 300, spent: 100, share: 0.75 });
  });
  it("falls back to what is left", () => {
    expect(dayMoney({ left: 50, spent: 50, safe_to_spend_per_day: null }).amount).toBe(50);
  });
  it("says how far over, with nothing left", () => {
    expect(dayMoney({ left: -120, spent: 920, safe_to_spend_per_day: 0 })).toEqual({ over: true, amount: 120, spent: 920, share: 0 });
  });
  it("is empty rather than broken with no money at all", () => {
    expect(dayMoney({ left: 0, spent: 0, safe_to_spend_per_day: 0 }).share).toBe(0);
  });
  // The API sends some amounts as strings.
  it("reads amounts sent as text", () => {
    expect(dayMoney({ left: "80.5" as never, spent: "19.5" as never, safe_to_spend_per_day: null }).share).toBeCloseTo(0.805);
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
