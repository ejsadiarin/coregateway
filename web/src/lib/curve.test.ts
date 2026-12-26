import { describe, expect, it } from "vitest";
import { type Point, monotonePath } from "./curve";

const through = (ys: number[]): Point[] => ys.map((y, i) => ({ x: i * 10, y }));

// Every height the path reaches, sampled along each of its cubics.
function heights(path: string): number[][] {
  const [start, ...curves] = path.slice(1).split("C").map((part) => part.trim().split(/\s+/).map(Number));
  let from = start[1];
  return curves.map(([, y1, , y2, , to]) => {
    const p0 = from;
    from = to;
    return Array.from({ length: 21 }, (_, i) => {
      const t = i / 20;
      return (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * y1 + 3 * (1 - t) * t ** 2 * y2 + t ** 3 * to;
    });
  });
}

describe("monotonePath", () => {
  it("goes through its points and never past them", () => {
    const ys = [8, 12, 28, 28, 12, 16, 20, 3, 40];
    const pieces = heights(monotonePath(through(ys)));
    expect(pieces).toHaveLength(ys.length - 1);
    pieces.forEach((piece, i) => {
      expect(piece[0]).toBeCloseTo(ys[i]);
      expect(piece[20]).toBeCloseTo(ys[i + 1]);
      expect(Math.min(...piece)).toBeGreaterThanOrEqual(Math.min(ys[i], ys[i + 1]) - 0.02);
      expect(Math.max(...piece)).toBeLessThanOrEqual(Math.max(ys[i], ys[i + 1]) + 0.02);
    });
  });

  it("draws nothing for no points, and only a start for one", () => {
    expect(monotonePath([])).toBe("");
    expect(monotonePath([{ x: 1, y: 2 }])).toBe("M1 2");
  });
});
