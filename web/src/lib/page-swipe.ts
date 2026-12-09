// Swipe to page a calendar (coregateway#154): on a touch screen, a drag
// left shows the next month or week and a drag right the previous one.
// These are the gesture's decisions; CalendarGrid listens for the touches.

export const PAGE_SWIPE = {
  // How far the finger has to travel sideways.
  distance: 50,
  // How much more sideways than up or down it has to be.
  ratio: 1.5,
  // A touch that starts this close to the screen's side is the phone's back
  // gesture, not ours.
  edge: 24,
};

// pageSwipe reads a finger that went down at x (of a screen width wide)
// and lifted dx, dy from there: 1 for the next page (it went left), -1 for
// the previous one (it went right), 0 for anything else (a tap, a scroll, a
// diagonal, a drag from the edge).
export function pageSwipe(x: number, width: number, dx: number, dy: number): -1 | 0 | 1 {
  if (x < PAGE_SWIPE.edge || x > width - PAGE_SWIPE.edge) return 0;
  if (Math.abs(dx) < PAGE_SWIPE.distance || Math.abs(dx) < PAGE_SWIPE.ratio * Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}
