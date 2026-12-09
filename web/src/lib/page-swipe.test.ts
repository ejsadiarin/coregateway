import { describe, expect, it } from "vitest";
import { fromEdge, swipeAxis, swipeTo } from "@/lib/page-swipe";

describe("swipeAxis", () => {
  it("waits until the drag is big enough to tell", () => {
    expect(swipeAxis(4, -3)).toBeNull();
  });

  it("reads a sideways drag as a swipe and anything else as a scroll", () => {
    expect(swipeAxis(-30, 5)).toBe("x");
    expect(swipeAxis(20, 0)).toBe("x");
    expect(swipeAxis(5, 30)).toBe("y");
    expect(swipeAxis(-20, 20)).toBe("y");
  });
});

describe("swipeTo", () => {
  const w = 390;
  it("moves on past a far enough drag, either way", () => {
    expect(swipeTo(-120, w, 0)).toBe(1);
    expect(swipeTo(120, w, 0)).toBe(-1);
  });

  it("moves on for a quick flick", () => {
    expect(swipeTo(-40, w, -0.8)).toBe(1);
  });

  it("springs back from a short, slow or reversed drag", () => {
    expect(swipeTo(-40, w, -0.1)).toBe(0);
    expect(swipeTo(-10, w, -1)).toBe(0);
    expect(swipeTo(-40, w, 0.8)).toBe(0);
  });
});

describe("fromEdge", () => {
  it("leaves the screen's sides to the phone's back gesture", () => {
    expect(fromEdge(10, 390)).toBe(true);
    expect(fromEdge(380, 390)).toBe(true);
    expect(fromEdge(200, 390)).toBe(false);
  });
});
