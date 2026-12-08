// Lanes for a calendar's week row (coregateway#152): each thing on the
// calendar runs from its first day to its last, and a week row shows it as
// one bar across the days it covers there, in the lowest lane free on all
// of them, as Google Calendar does.

// A span is anything with a first and last day (YYYY-MM-DD, inclusive).
export interface Span {
  start: string;
  end: string;
}

// A segment is a span's part in one week row: from column col (0 = the
// row's first day) for span columns, in lane. startsHere and endsHere say
// the span's own first and last days are in this row.
export interface Segment<T extends Span> {
  item: T;
  col: number;
  span: number;
  lane: number;
  startsHere: boolean;
  endsHere: boolean;
}

// layoutWeek places the items in a row of days (null for a month's
// padding) into lanes. Longer spans and earlier starts take the lower
// lanes; otherwise items keep the order given.
export function layoutWeek<T extends Span>(days: (string | null)[], items: T[]): Segment<T>[] {
  const real = days.map((d, i) => ({ d, i })).filter((x): x is { d: string; i: number } => x.d !== null);
  if (real.length === 0) return [];
  const first = real[0].d;
  const last = real[real.length - 1].d;
  const colOf = new Map(real.map(({ d, i }) => [d, i]));

  const segs = items
    .map((item, order) => {
      if (item.end < first || item.start > last) return null;
      const from = item.start < first ? first : item.start;
      const to = item.end > last ? last : item.end;
      const col = colOf.get(from)!;
      return { item, order, col, span: colOf.get(to)! - col + 1, startsHere: item.start >= first, endsHere: item.end <= last };
    })
    .filter((s) => s !== null)
    .sort((a, b) => a.col - b.col || b.span - a.span || a.order - b.order);

  // taken[lane][col] says the lane is used on that day.
  const taken: boolean[][] = [];
  return segs.map(({ item, col, span, startsHere, endsHere }) => {
    let lane = 0;
    for (;; lane++) {
      const row = (taken[lane] ??= Array(days.length).fill(false));
      let free = true;
      for (let c = col; c < col + span; c++) if (row[c]) free = false;
      if (free) {
        for (let c = col; c < col + span; c++) row[c] = true;
        break;
      }
    }
    return { item, col, span, lane, startsHere, endsHere };
  });
}

// hiddenPerDay counts, for each column, the segments covering it in a lane
// at or past limit: what a row showing limit lanes leaves out there.
export function hiddenPerDay<T extends Span>(segs: Segment<T>[], columns: number, limit: number): number[] {
  const hidden = Array(columns).fill(0);
  for (const s of segs) {
    if (s.lane < limit) continue;
    for (let c = s.col; c < s.col + s.span; c++) hidden[c]++;
  }
  return hidden;
}
