// growPage opens a page out of the tile tapped (coregateway#238): the tile
// grows into the page's place, by the View Transitions API. Where that is
// missing, or motion is reduced, the page just opens.

type ViewTransitionDocument = Document & {
  startViewTransition?: (update: () => Promise<void>) => { finished: Promise<void> };
};

const NAME = "grown-page";

export function growPage(tile: HTMLElement, open: () => void) {
  const doc = document as ViewTransitionDocument;
  if (!doc.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return open();
  const root = document.documentElement;
  const before = document.querySelector("main");
  let page: HTMLElement | null = null;
  tile.style.viewTransitionName = NAME;
  root.classList.add("growing-page");
  const transition = doc.startViewTransition(async () => {
    open();
    // The router renders in its own time; the shell's main is a new element
    // for each page. Frames are paused here, so this waits by the clock.
    for (let i = 0; i < 60 && document.querySelector("main") === before; i++) await new Promise((r) => setTimeout(r, 8));
    tile.style.viewTransitionName = "";
    page = document.querySelector("main");
    if (page) page.style.viewTransitionName = NAME;
  });
  const clear = () => {
    tile.style.viewTransitionName = "";
    if (page) page.style.viewTransitionName = "";
    root.classList.remove("growing-page");
  };
  transition.finished.then(clear, clear);
}
