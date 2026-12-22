import { describe, expect, it } from "vitest";
import { swipeCloses } from "./use-swipe-down";

describe("swipeCloses", () => {
  it("closes on a long pull or a flick, not a nudge", () => {
    expect(swipeCloses(120, 0)).toBe(true);
    expect(swipeCloses(20, 900)).toBe(true);
    expect(swipeCloses(40, 100)).toBe(false);
  });
  it("stays when flicked back up", () => {
    expect(swipeCloses(200, -600)).toBe(false);
  });
});
