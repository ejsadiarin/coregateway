import { describe, expect, it } from "vitest";
import { conversionLabel } from "./conversion";
import { entryOf } from "./ledger";
import { keepRate, ownAmounts, ownConversionOf } from "./own-rate";
import { recordItems, waitingEntries } from "./outbox-records";
import { entryInput, entryRequest } from "@/hooks/use-ledger";
import { changedFields } from "./outbox-edits";
import type { Income } from "@/types/api";

const record = {
  id: "i1", amount: 100, currency: "USD", exchange_rate: "59.8", amount_php: "5980", rate_date: "2026-11-20", own_rate: true,
  date: "2026-11-20", description: "gift", priority: "want", status: "posted", created_at: "", updated_at: "",
} as Income;

describe("own conversion", () => {
  it("works out the other number, keeping given pesos exactly", () => {
    expect(ownAmounts(100, ownConversionOf({ by: "pesos", text: "5,980" }))).toEqual({ pesos: 5980, rate: 59.8 });
    expect(ownAmounts(3, ownConversionOf({ by: "pesos", text: "100.01" }))).toEqual({ pesos: 100.01, rate: 33.33666667 });
    expect(ownAmounts(10, ownConversionOf({ by: "rate", text: "59.8" }))).toEqual({ pesos: 598, rate: 59.8 });
  });

  it("is CORE's rate when empty or not a number above 0", () => {
    for (const text of ["", "0", ".", "1.2.3", "0.001"]) expect(ownConversionOf({ by: "pesos", text })).toBeUndefined();
    expect(ownConversionOf(null)).toBeUndefined();
  });

  it("keeps the rate when the amount changes", () => {
    expect(keepRate({ by: "pesos", text: "5980" }, 100)).toEqual({ by: "rate", text: "59.8" });
    // Pesos typed before any amount stay pesos.
    expect(keepRate({ by: "pesos", text: "5980" }, 0)).toEqual({ by: "pesos", text: "5980" });
  });

  it("says whose rate a record uses", () => {
    expect(conversionLabel(entryOf("income", record))).toBe("$100.00 · ₱5,980.00 at 59.8 (your rate)");
  });

  it("sends it only when an edit changes it", () => {
    const entry = entryOf("income", record);
    const prev = entryRequest("income", entryInput(entry));
    const edit = (own: Parameters<typeof entryRequest>[1]["own"], notes = "") =>
      changedFields(entryRequest("income", entryInput(entry, { own, notes })), prev);
    expect(edit({ amount_php: 5980 }, "hi")).toEqual({ notes: "hi" });
    expect(edit({ amount_php: 6000 })).toEqual({ own_conversion: { amount_php: 6000 } });
    expect(edit(null)).toEqual({ own_conversion: {} });
  });

  it("shows as set, not estimated, while it waits to send", () => {
    const request = { ...entryRequest("income", entryInput(entryOf("income", record))) } as Parameters<typeof recordItems>[0]["request"];
    const items = recordItems({ account: "a", kind: "income", id: "i1", request, now: new Date(), seq: () => 1, tagIds: [] });
    const [entry] = waitingEntries(items, "income");
    expect(entry.conversion).toMatchObject({ amountPHP: 5980, exchangeRate: 59.8, own: true });
    expect(entry.estimated).toBeUndefined();
  });
});
