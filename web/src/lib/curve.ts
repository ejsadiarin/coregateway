export interface Point {
  x: number;
  y: number;
}

// monotonePath is a smooth SVG path through points in order of x that never
// goes past them (Fritsch and Carlson's monotone cubic, 1980): between two
// points it stays between their heights, so a peak on it is a real one.
export function monotonePath(points: Point[]): string {
  const n = points.length;
  if (n === 0) return "";
  const at = (v: number) => Number(v.toFixed(2));
  let d = `M${at(points[0].x)} ${at(points[0].y)}`;
  if (n === 1) return d;
  const slope = points.slice(1).map((p, i) => (p.y - points[i].y) / (p.x - points[i].x || 1));
  const tangent = points.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    const [a, b] = [slope[i - 1], slope[i]];
    // Flat where it turns, and never steeper than three times either side.
    return a * b <= 0 ? 0 : Math.sign(a) * Math.min(Math.abs(a + b) / 2, 3 * Math.abs(a), 3 * Math.abs(b));
  });
  for (let i = 0; i < n - 1; i++) {
    const [p, q] = [points[i], points[i + 1]];
    const third = (q.x - p.x) / 3;
    d += `C${at(p.x + third)} ${at(p.y + tangent[i] * third)} ${at(q.x - third)} ${at(q.y - tangent[i + 1] * third)} ${at(q.x)} ${at(q.y)}`;
  }
  return d;
}
