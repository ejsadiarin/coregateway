import { afterEach, describe, expect, it, vi } from "vitest";
import { todayISODate } from "@/lib/budget-period";
import { notYet } from "@/lib/budget-sync";
import { clockOf, statusOf, today } from "@/lib/ledger";
import { setOwnerZone } from "@/lib/owner-day";

// coregateway#283, T5: one today, the owner's, whatever zone the device is in.
describe("the owner's today", () => {
  afterEach(() => {
    setOwnerZone(undefined);
    vi.useRealTimers();
  });

  it("is the saved zone's date, and goes with the time offered beside it", () => {
    vi.useFakeTimers({ now: new Date("2026-12-27T15:30:00Z") }); // 28 Dec 00:30 in Tokyo, 27 Dec 23:30 in Manila
    setOwnerZone("Asia/Manila");
    expect([today(), clockOf(new Date().toISOString(), "Asia/Manila")]).toEqual(["2026-12-27", "23:30"]);
    setOwnerZone("Asia/Tokyo");
    expect(today()).toBe("2026-12-28");
  });

  it("decides what is planned, on every screen", () => {
    vi.useFakeTimers({ now: new Date("2026-12-27T15:30:00Z") });
    setOwnerZone("Asia/Manila");
    expect(todayISODate()).toBe("2026-12-27");
    expect(statusOf("posted", "2026-12-28")).toBe("pending");
    expect(notYet({ kind: "expense", id: "e", date: "2026-12-28", posted_at: "" })).toBe(true);
    setOwnerZone("Asia/Tokyo");
    expect(statusOf("posted", "2026-12-28")).toBe("posted");
  });
});
