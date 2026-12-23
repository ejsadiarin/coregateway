import { describe, expect, it } from "vitest";
import { movers, owedText, without, type Outlook } from "./outlook";

describe("movers", () => {
  it("puts the biggest change first, up or down, and leaves out small ones", () => {
    const c = (name: string, last_30_days: number, usual_30_days: number) => ({ name, last_30_days, usual_30_days });
    expect(movers([c("food", 13842, 7296), c("travel", 0, 2180), c("other", 450, 400)]).map((m) => [m.name, m.change])).toEqual([["food", 6546], ["travel", -2180]]);
  });
});

describe("without", () => {
  it("drops a dismissed nudge, person or salary at once", () => {
    const o = { nudges: [{ key: "a" }, { key: "salary:1" }], owed: [{ key: "p" }], plan: { salary: { key: "salary:1" } } } as unknown as Outlook;
    expect(without(o, "salary:1")).toMatchObject({ nudges: [{ key: "a" }], plan: { salary: null } });
    expect(without(o, "p").owed).toEqual([]);
  });
});

describe("owedText", () => {
  it("lists what is open and the total", () => {
    const text = owedText({ name: "Zel", total: 470, since: "", key: "", items: [{ expense_id: "1", date: "d1", description: "Beer", amount: 295 }, { expense_id: "2", date: "d2", description: "Tea", amount: 175 }] }, (n) => `₱${n}`, (d) => d);
    expect(text).toContain("Hi Zel!");
    expect(text).toContain("- Beer, d1: ₱295\n- Tea, d2: ₱175\nTotal: ₱470");
  });
});
