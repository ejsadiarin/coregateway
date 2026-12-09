// Swipe to page a calendar (coregateway#154): on a touch screen the page
// follows the finger sideways, the next or previous month or week showing
// beside it, and letting go far or fast enough moves there. These are the
// gesture's decisions; CalendarGrid moves the pages.

export const PAGE_SWIPE = {
  // How far the finger moves before the drag is read as sideways or not.
  slop: 10,
  // How much more sideways than up or down a drag has to be.
  ratio: 1.2,
  // A touch that starts this close to the screen's side is the phone's back
  // gesture, not ours.
  edge: 24,
  // Letting go past this share of the page's width (or this many pixels,
  // whichever is less) moves to the next page...
  share: 0.3,
  distance: 90,
  // ...and so does a flick at this speed (px/ms) past a short way.
  flick: 0.4,
  flickDistance: 24,
};

// fromEdge says a touch at x is in the strip at either side of a screen
// width wide that the phone keeps for its back gesture.
export const fromEdge = (x: number, width: number) => x < PAGE_SWIPE.edge || x > width - PAGE_SWIPE.edge;

// swipeAxis reads a drag of dx, dy from where the finger went down: "x" once
// it is clearly sideways, "y" once it is anything else (a scroll, a
// diagonal), and null while it is too small to tell.
export function swipeAxis(dx: number, dy: number): "x" | "y" | null {
  if (Math.abs(dx) < PAGE_SWIPE.slop && Math.abs(dy) < PAGE_SWIPE.slop) return null;
  return Math.abs(dx) > PAGE_SWIPE.ratio * Math.abs(dy) ? "x" : "y";
}

// swipeTo decides where a sideways drag of dx across a page width wide,
// let go at velocity px/ms (negative leftward), lands: 1 for the next page
// (it went left), -1 for the previous one, 0 to spring back.
export function swipeTo(dx: number, width: number, velocity: number): -1 | 0 | 1 {
  const far = Math.abs(dx) >= Math.min(width * PAGE_SWIPE.share, PAGE_SWIPE.distance);
  const flicked =
    Math.abs(velocity) >= PAGE_SWIPE.flick &&
    Math.abs(dx) >= PAGE_SWIPE.flickDistance &&
    Math.sign(velocity) === Math.sign(dx);
  if (!far && !flicked) return 0;
  return dx < 0 ? 1 : -1;
}
