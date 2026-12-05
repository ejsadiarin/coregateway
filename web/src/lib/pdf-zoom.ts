// Zoom in the Feed's PDF viewer (#141): a multiple of fitting the page to
// the screen's width, set by the buttons, a pinch, or ctrl + the wheel (a
// trackpad's pinch). Zooming keeps the point under the fingers or the
// pointer where it was.

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;
// Where Zoom in and Zoom out stop.
export const ZOOM_STEPS = [1, 1.5, 2, 3, 4];

export const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

// stepZoom is the next stop in (dir 1) or out (dir -1) from z, which may
// lie between stops after a pinch.
export function stepZoom(z: number, dir: 1 | -1): number {
  const near = 0.01;
  if (dir === 1) return ZOOM_STEPS.find((s) => s > z + near) ?? MAX_ZOOM;
  return [...ZOOM_STEPS].reverse().find((s) => s < z - near) ?? MIN_ZOOM;
}

export interface Point {
  x: number;
  y: number;
}

// The scroller as a zoom finds it. The pages, their gaps and padding all
// grow with zoom, so the content is baseWidth × zoom wide, centred while
// it is narrower than the view.
export interface ZoomView {
  scrollLeft: number;
  scrollTop: number;
  viewWidth: number;
  baseWidth: number;
}

// zoomScroll is where the scroller goes when zoom becomes next, so that
// the point of the document that was at from (in the view) ends up at to:
// the same place for a button or the wheel, where the fingers moved to for
// a pinch.
export function zoomScroll(view: ZoomView, zoom: number, next: number, from: Point, to: Point = from) {
  const offset = (z: number) => Math.max(0, (view.viewWidth - view.baseWidth * z) / 2);
  const docX = (view.scrollLeft + from.x - offset(zoom)) / zoom;
  const docY = (view.scrollTop + from.y) / zoom;
  return {
    left: Math.max(0, docX * next + offset(next) - to.x),
    top: Math.max(0, docY * next - to.y),
  };
}

// pinchZoom is the zoom two fingers make, from start apart at startZoom to
// now apart.
export const pinchZoom = (startZoom: number, start: number, now: number) =>
  clampZoom(start > 0 ? (startZoom * now) / start : startZoom);

// wheelZoom is the zoom after ctrl + one wheel turn of deltaY (a
// trackpad's pinch sends small ones): smooth either way.
export const wheelZoom = (zoom: number, deltaY: number) => clampZoom(zoom * Math.exp(-deltaY / 100));
