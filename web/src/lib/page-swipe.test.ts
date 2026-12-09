import { describe, expect, it } from "vitest";
import { pageSwipe } from "@/lib/page-swipe";

describe("pageSwipe", () => {
  const w = 400;
  it("goes to the next page on a swipe left and back on a swipe right", () => {
    expect(pageSwipe(300, w, -120, 10)).toBe(1);
    expect(pageSwipe(100, w, 120, -10)).toBe(-1);
  });

  it("leaves taps, short drags and scrolls alone", () => {
    expect(pageSwipe(200, w, 0, 0)).toBe(0);
    expect(pageSwipe(200, w, -30, 0)).toBe(0);
    expect(pageSwipe(200, w, -60, 200)).toBe(0);
    expect(pageSwipe(200, w, -90, 70)).toBe(0);
  });

  it("leaves a drag from the screen's edge to the phone", () => {
    expect(pageSwipe(10, w, 150, 0)).toBe(0);
    expect(pageSwipe(392, w, -150, 0)).toBe(0);
  });
});
