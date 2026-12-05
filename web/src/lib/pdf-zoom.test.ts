import { describe, expect, it } from "vitest";
import { clampZoom, MAX_ZOOM, pinchZoom, stepZoom, wheelZoom, zoomScroll } from "./pdf-zoom";

describe("stepZoom", () => {
  it("moves to the next stop, from a stop or between them", () => {
    expect(stepZoom(1, 1)).toBe(1.5);
    expect(stepZoom(1.7, 1)).toBe(2);
    expect(stepZoom(1.7, -1)).toBe(1.5);
    expect(stepZoom(2, -1)).toBe(1.5);
  });

  it("stays within 1 and 4", () => {
    expect(stepZoom(1, -1)).toBe(1);
    expect(stepZoom(MAX_ZOOM, 1)).toBe(MAX_ZOOM);
  });
});

describe("zoomScroll", () => {
  const phone = { scrollLeft: 0, scrollTop: 1000, viewWidth: 390, baseWidth: 390 };

  it("keeps the point under the fingers where it was", () => {
    const at = { x: 100, y: 200 };
    const s = zoomScroll(phone, 1, 2, at);
    // The document point was (100, 1200) at 1×, (200, 2400) at 2×.
    expect(s).toEqual({ left: 100, top: 2200 });
  });

  it("follows the fingers as they move during a pinch", () => {
    const s = zoomScroll(phone, 1, 2, { x: 100, y: 200 }, { x: 150, y: 300 });
    expect(s).toEqual({ left: 50, top: 2100 });
  });

  it("allows for pages centred on a screen wider than they are", () => {
    // 924px of content centred in 1280: it starts 178px in.
    const desk = { scrollLeft: 0, scrollTop: 0, viewWidth: 1280, baseWidth: 924 };
    const s = zoomScroll(desk, 1, 2, { x: 640, y: 0 });
    // The centre of the page stays at the centre of the screen.
    expect(s.left).toBeCloseTo(924 - 640);
    // Zooming back out to fit scrolls back to the start.
    expect(zoomScroll({ ...desk, scrollLeft: 284 }, 2, 1, { x: 640, y: 0 }).left).toBe(0);
  });

  it("never scrolls before the start", () => {
    expect(zoomScroll(phone, 2, 1, { x: 0, y: 0 }, { x: 300, y: 3000 })).toEqual({ left: 0, top: 0 });
  });
});

describe("pinchZoom and wheelZoom", () => {
  it("zoom with the fingers' spread, within 1 and 4", () => {
    expect(pinchZoom(1, 100, 200)).toBe(2);
    expect(pinchZoom(2, 100, 50)).toBe(1);
    expect(pinchZoom(2, 100, 1000)).toBe(4);
    expect(pinchZoom(1.5, 0, 100)).toBe(1.5);
  });

  it("zoom in as the wheel turns up, out as it turns down", () => {
    expect(wheelZoom(2, -10)).toBeGreaterThan(2);
    expect(wheelZoom(2, 10)).toBeLessThan(2);
    expect(wheelZoom(1, 500)).toBe(1);
    expect(clampZoom(9)).toBe(4);
  });
});
