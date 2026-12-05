import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Download, FileText, Loader2, Maximize2, RotateCw, X, ZoomIn, ZoomOut } from "lucide-react";
import { getDocument, GlobalWorkerOptions, InvalidPDFException, PasswordException, TextLayer } from "pdfjs-dist";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { Attachment } from "@/lib/attachments";
import { PDFJS_ASSETS_MOUNT } from "@/lib/pdf-assets";
import { clampZoom, MIN_ZOOM, MAX_ZOOM, pinchZoom, stepZoom, wheelZoom, zoomScroll, type Point } from "@/lib/pdf-zoom";
import { Button } from "@/components/ui/button";
import { useSave } from "./use-save";
import "./pdf-text-layer.css";

// The Feed's PDF viewer (#140): a PDF attached to a note, read in the app
// instead of downloaded. pdf.js draws each page to a canvas as it nears
// the screen, the same on every phone and desktop (Chrome on Android shows
// no PDF inline), with each page's text laid invisibly over it so it can be
// selected (#141). This module is loaded only when a PDF is first opened.

// One worker, bundled by Vite as a plain .js chunk (nginx serves .mjs as
// application/octet-stream, which a module worker refuses), kept for
// every PDF opened while the app is open.
GlobalWorkerOptions.workerPort = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), {
  type: "module",
});

// Safari refuses a canvas over 16,777,216 pixels; a page drawn sharper
// than that is drawn at the most it allows.
const MAX_CANVAS_AREA = 16_000_000;
// Space around and between pages at 1× (it grows with zoom, so zooming
// keeps its place), in CSS pixels, and the widest a page is fitted to on a
// wide screen.
const GAP = 12;
const MAX_FIT = 900;
// How long zooming rests before a page is drawn again at its new size; it
// shows the old drawing stretched until then.
const REDRAW_AFTER = 150;

type Size = { width: number; height: number };
type Problem = "password" | "invalid" | "load";

const problemText: Record<Problem, string> = {
  password: "This PDF is password-protected. Download it to open it.",
  invalid: "This PDF couldn't be read. Download it to open it elsewhere.",
  load: "Couldn't load this PDF. Check your connection and try again.",
};

// loadPdf fetches a PDF and opens it with pdf.js (ready), with every
// page's size at scale 1 so the pages can be laid out before they are
// drawn. close stops a load still under way and frees the document and
// its worker.
function loadPdf(url: string): { ready: Promise<{ doc: PDFDocumentProxy; sizes: Size[] }>; close: () => void } {
  let task: ReturnType<typeof getDocument> | undefined;
  let closed = false;
  const ready = (async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`status ${res.status}`);
    const data = new Uint8Array(await res.arrayBuffer());
    if (closed) throw new Error("closed");
    task = getDocument({
      data,
      cMapUrl: `${PDFJS_ASSETS_MOUNT}cmaps/`,
      cMapPacked: true,
      standardFontDataUrl: `${PDFJS_ASSETS_MOUNT}standard_fonts/`,
      iccUrl: `${PDFJS_ASSETS_MOUNT}iccs/`,
      wasmUrl: `${PDFJS_ASSETS_MOUNT}wasm/`,
    });
    const doc = await task.promise;
    const sizes = await Promise.all(
      Array.from({ length: doc.numPages }, (_, i) =>
        doc.getPage(i + 1).then((p) => {
          const v = p.getViewport({ scale: 1 });
          return { width: v.width, height: v.height };
        }),
      ),
    );
    return { doc, sizes };
  })();
  return {
    ready,
    close: () => {
      closed = true;
      void task?.destroy();
    },
  };
}

const problemOf = (err: unknown): Problem =>
  err instanceof PasswordException ? "password" : err instanceof InvalidPDFException ? "invalid" : "load";

// PdfPage is one page, its box laid out at width from the start, drawn
// only while it is near the screen (and dropped once it is far, so a long
// PDF holds a few canvases at most), with its text over it to select.
function PdfPage({
  doc,
  number,
  size,
  width,
  root,
  onRef,
}: {
  doc: PDFDocumentProxy;
  number: number;
  size: Size;
  width: number;
  root: HTMLElement | null;
  onRef: (n: number, el: HTMLDivElement | null) => void;
}) {
  const holder = useRef<HTMLDivElement | null>(null);
  const textBox = useRef<HTMLDivElement | null>(null);
  const text = useRef<{ page: PDFPageProxy; layer: TextLayer } | null>(null);
  const [near, setNear] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const drawnRef = useRef(false);
  // The page's scale on screen: CSS pixels per PDF point.
  const scale = width / size.width;
  const scaleRef = useRef(scale);
  scaleRef.current = scale;

  useEffect(() => {
    const el = holder.current;
    if (!el || !root) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root, rootMargin: "150% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [root]);

  // The text, laid out once the page nears the screen; zoom then only
  // changes --total-scale-factor, which it is sized by.
  useEffect(() => {
    const box = textBox.current;
    if (!box || !near) return;
    let cancelled = false;
    doc.getPage(number).then(
      (page) => {
        if (cancelled) return;
        const layer = new TextLayer({
          textContentSource: page.streamTextContent(),
          container: box,
          viewport: page.getViewport({ scale: scaleRef.current }),
        });
        text.current = { page, layer };
        layer.render().catch(() => {}); // cancelled, or a page with no text
      },
      () => {},
    );
    return () => {
      cancelled = true;
      text.current?.layer.cancel();
      text.current = null;
      box.replaceChildren();
    };
  }, [doc, number, near]);

  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    if (!near || width <= 0) {
      el.replaceChildren();
      drawnRef.current = false;
      setDrawn(false);
      return;
    }
    let cancelled = false;
    let task: { cancel(): void } | undefined;
    const draw = () =>
      doc.getPage(number).then(
        (page) => {
          if (cancelled) return;
          const dpr = window.devicePixelRatio || 1;
          const sharp = (width * dpr) / size.width;
          const viewport = page.getViewport({
            scale: Math.min(sharp, Math.sqrt(MAX_CANVAS_AREA / (size.width * size.height))),
          });
          // Drawn on a fresh canvas and swapped in once done, so zooming
          // never blanks a page.
          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          canvas.className = "block h-full w-full";
          canvas.setAttribute("aria-hidden", "true");
          const render = page.render({ canvas, viewport });
          task = render;
          render.promise.then(
            () => {
              if (cancelled) return;
              el.replaceChildren(canvas);
              drawnRef.current = true;
              setDrawn(true);
            },
            () => {}, // cancelled, or a page pdf.js couldn't draw: it stays blank
          );
          // The text's widths are measured again at the new size.
          text.current?.layer.update({ viewport: text.current.page.getViewport({ scale: width / size.width }) });
        },
        () => {},
      );
    // A page already drawn waits for zooming to rest; a new one draws now.
    const timer = setTimeout(draw, drawnRef.current ? REDRAW_AFTER : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      task?.cancel();
    };
  }, [doc, number, near, width, size.width, size.height]);

  return (
    <div
      ref={(el) => onRef(number, el)}
      role="group"
      aria-label={`Page ${number}`}
      className="relative mx-auto shrink-0 bg-white shadow-md"
      style={
        {
          width,
          height: (width * size.height) / size.width,
          "--total-scale-factor": scale,
          "--scale-round-x": "1px",
          "--scale-round-y": "1px",
        } as CSSProperties
      }
    >
      <div ref={holder} className="absolute inset-0" />
      {!drawn && (
        <span className="absolute inset-0 flex items-center justify-center text-neutral-400">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
        </span>
      )}
      {/* While a selection is being dragged, the end of the text covers
          the page, so it doesn't jump back to the start (pdf.js). */}
      <div
        ref={textBox}
        className="textLayer"
        onPointerDown={(e) => {
          const box = e.currentTarget;
          box.classList.add("selecting");
          const done = () => box.classList.remove("selecting");
          document.addEventListener("pointerup", done, { once: true });
          document.addEventListener("pointercancel", done, { once: true });
        }}
      />
    </div>
  );
}

// PdfViewer is a full-screen reader over one PDF attachment: its pages one
// under another, which page is showing, zoom, Download, and Close.
export default function PdfViewer({ attachment: a, onClose }: { attachment: Attachment; onClose: () => void }) {
  const [state, setState] = useState<
    | { status: "loading" }
    | { status: "ready"; doc: PDFDocumentProxy; sizes: Size[] }
    | { status: "failed"; problem: Problem }
  >({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [page, setPage] = useState(1);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [fit, setFit] = useState(0);
  const pages = useRef(new Map<number, HTMLDivElement>());
  const { save, saving, error: saveError } = useSave("Couldn't download this PDF. Try again.");

  useEffect(() => {
    if (!a.url) return;
    let gone = false;
    setState({ status: "loading" });
    const load = loadPdf(a.url);
    load.ready.then(
      (r) => !gone && setState({ status: "ready", ...r }),
      (err: unknown) => !gone && setState({ status: "failed", problem: problemOf(err) }),
    );
    return () => {
      gone = true;
      load.close();
    };
  }, [a.url, attempt]);

  // The width that fits a page to the screen (up to MAX_FIT), kept as the
  // screen turns.
  useEffect(() => {
    if (!scroller) return;
    const ro = new ResizeObserver(([e]) => setFit(Math.max(0, Math.min(MAX_FIT, e.contentRect.width - 2 * GAP))));
    ro.observe(scroller);
    return () => ro.disconnect();
  }, [scroller]);

  // Zooming keeps the point under the fingers or pointer (from, in the
  // view) where it was, or where the fingers moved to: the scroll it needs
  // is worked out now and applied once the new size is laid out.
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const fitRef = useRef(fit);
  fitRef.current = fit;
  const nextScroll = useRef<{ left: number; top: number } | null>(null);
  const zoomAround = useCallback(
    (next: number, from?: Point, to?: Point) => {
      const z = zoomRef.current;
      next = clampZoom(next);
      if (!scroller || Math.abs(next - z) < 0.001) return;
      const anchor = from ?? { x: scroller.clientWidth / 2, y: scroller.clientHeight / 2 };
      nextScroll.current = zoomScroll(
        {
          scrollLeft: scroller.scrollLeft,
          scrollTop: scroller.scrollTop,
          viewWidth: scroller.clientWidth,
          baseWidth: fitRef.current + 2 * GAP,
        },
        z,
        next,
        anchor,
        to ?? anchor,
      );
      zoomRef.current = next;
      setZoom(next);
    },
    [scroller],
  );
  useLayoutEffect(() => {
    if (!scroller || !nextScroll.current) return;
    scroller.scrollLeft = nextScroll.current.left;
    scroller.scrollTop = nextScroll.current.top;
    nextScroll.current = null;
  }, [zoom, scroller]);

  // A pinch, or ctrl + the wheel (a trackpad's pinch), zooms the PDF and
  // never the whole app. While fingers pinch, the pages are only scaled
  // with a transform; the new zoom is laid out when they lift.
  const content = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!scroller) return;
    const inView = (x: number, y: number): Point => {
      const r = scroller.getBoundingClientRect();
      return { x: x - r.left, y: y - r.top };
    };
    const spread = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const middle = (t: TouchList) => inView((t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2);
    let pinch: {
      spread: number;
      mid: Point;
      zoom: number;
      at: { scrollLeft: number; scrollTop: number };
      now: number;
      to: Point;
    } | null = null;
    const show = (scale: number, to: Point) => {
      const box = content.current;
      if (!box || !pinch) return;
      box.style.transformOrigin = `${pinch.at.scrollLeft + pinch.mid.x}px ${pinch.at.scrollTop + pinch.mid.y}px`;
      box.style.transform = `translate(${to.x - pinch.mid.x}px, ${to.y - pinch.mid.y}px) scale(${scale})`;
    };
    const start = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      const mid = middle(e.touches);
      pinch = {
        spread: spread(e.touches),
        mid,
        zoom: zoomRef.current,
        at: { scrollLeft: scroller.scrollLeft, scrollTop: scroller.scrollTop },
        now: zoomRef.current,
        to: mid,
      };
    };
    const move = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      pinch.now = pinchZoom(pinch.zoom, pinch.spread, spread(e.touches));
      pinch.to = middle(e.touches);
      show(pinch.now / pinch.zoom, pinch.to);
    };
    const end = (e: TouchEvent) => {
      if (!pinch || e.touches.length >= 2) return;
      const p = pinch;
      pinch = null;
      if (content.current) content.current.style.transform = "";
      // Should the browser have scrolled during the pinch, the point
      // pinched and where it shows have moved by as much.
      const from = {
        x: p.at.scrollLeft + p.mid.x - scroller.scrollLeft,
        y: p.at.scrollTop + p.mid.y - scroller.scrollTop,
      };
      zoomAround(p.now, from, { x: p.to.x + from.x - p.mid.x, y: p.to.y + from.y - p.mid.y });
    };
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const at = inView(e.clientX, e.clientY);
      zoomAround(wheelZoom(zoomRef.current, e.deltaY), at);
    };
    // Safari's own pinch events: stop them zooming the app.
    const gesture = (e: Event) => e.preventDefault();
    scroller.addEventListener("touchstart", start, { passive: true });
    scroller.addEventListener("touchmove", move, { passive: false });
    scroller.addEventListener("touchend", end);
    scroller.addEventListener("touchcancel", end);
    scroller.addEventListener("wheel", wheel, { passive: false });
    scroller.addEventListener("gesturestart", gesture);
    scroller.addEventListener("gesturechange", gesture);
    return () => {
      scroller.removeEventListener("touchstart", start);
      scroller.removeEventListener("touchmove", move);
      scroller.removeEventListener("touchend", end);
      scroller.removeEventListener("touchcancel", end);
      scroller.removeEventListener("wheel", wheel);
      scroller.removeEventListener("gesturestart", gesture);
      scroller.removeEventListener("gesturechange", gesture);
    };
  }, [scroller, zoomAround]);

  // The page showing is the last whose top has passed a third of the way
  // down the screen.
  const onScroll = useCallback(() => {
    if (!scroller) return;
    const line = scroller.scrollTop + scroller.clientHeight / 3;
    let showing = 1;
    for (const [n, el] of pages.current) if (el.offsetTop <= line && n > showing) showing = n;
    setPage(showing);
  }, [scroller]);

  const onRef = useCallback((n: number, el: HTMLDivElement | null) => {
    if (el) pages.current.set(n, el);
    else pages.current.delete(n);
  }, []);

  const width = fit * zoom;
  const gap = GAP * zoom;
  const count = state.status === "ready" ? state.doc.numPages : 0;
  const iconButton = "h-11 w-11 text-white hover:bg-white/10 hover:text-white disabled:opacity-40";

  return (
    <DialogPrimitive.Root open onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-neutral-900" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onKeyDown={(e) => {
            if (e.key === "+" || e.key === "=") zoomAround(stepZoom(zoom, 1));
            if (e.key === "-") zoomAround(stepZoom(zoom, -1));
          }}
          className="fixed inset-0 z-50 flex flex-col bg-neutral-900 text-white focus:outline-none"
        >
          <div className="flex items-center gap-1 border-b border-white/10 px-2 pb-1 pt-[max(0.5rem,env(safe-area-inset-top))]">
            <FileText className="ml-1 h-4 w-4 shrink-0 text-white/60" aria-hidden />
            <div className="min-w-0 flex-1 px-1">
              <DialogPrimitive.Title className="truncate text-sm font-medium">{a.filename}</DialogPrimitive.Title>
              <p className="font-mono text-[11px] tabular-nums tracking-wide text-white/60" aria-live="polite">
                {count > 0 ? `Page ${page} of ${count}` : state.status === "loading" ? "Opening…" : " "}
              </p>
            </div>
            {state.status === "ready" && (
              <div className="flex" role="group" aria-label="Zoom">
                <Button
                  variant="ghost"
                  size="icon"
                  className={iconButton}
                  onClick={() => zoomAround(stepZoom(zoom, -1))}
                  disabled={zoom <= MIN_ZOOM}
                  aria-label="Zoom out"
                >
                  <ZoomOut className="h-5 w-5" aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className={iconButton}
                  onClick={() => zoomAround(stepZoom(zoom, 1))}
                  disabled={zoom >= MAX_ZOOM}
                  aria-label="Zoom in"
                >
                  <ZoomIn className="h-5 w-5" aria-hidden />
                </Button>
                {zoom > MIN_ZOOM && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className={iconButton}
                    onClick={() => zoomAround(MIN_ZOOM)}
                    aria-label="Fit to width"
                  >
                    <Maximize2 className="h-4 w-4" aria-hidden />
                  </Button>
                )}
              </div>
            )}
            <Button
              variant="ghost"
              size="icon"
              className={iconButton}
              disabled={saving || !a.url}
              onClick={() => save(a)}
              aria-label="Download"
            >
              {saving ? (
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
              ) : (
                <Download className="h-5 w-5" aria-hidden />
              )}
            </Button>
            <DialogPrimitive.Close asChild>
              <Button variant="ghost" size="icon" className={iconButton} aria-label="Close">
                <X className="h-5 w-5" aria-hidden />
              </Button>
            </DialogPrimitive.Close>
          </div>
          {saveError && (
            <p role="alert" className="px-4 py-1 text-sm text-red-300">
              {saveError}
            </p>
          )}
          <div
            ref={setScroller}
            onScroll={onScroll}
            className="min-h-0 flex-1 touch-pan-x touch-pan-y overflow-auto overscroll-contain pb-[env(safe-area-inset-bottom)]"
          >
            {state.status === "loading" && (
              <div className="flex h-full items-center justify-center" role="status" aria-label="Opening PDF">
                <Loader2 className="h-6 w-6 animate-spin text-white/70" aria-hidden />
              </div>
            )}
            {state.status === "failed" && (
              <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center text-sm text-white/80">
                <FileText className="h-8 w-8" aria-hidden />
                <p role="alert">{problemText[state.problem]}</p>
                <div className="flex gap-2">
                  {state.problem === "load" && (
                    <Button variant="secondary" className="min-h-11" onClick={() => setAttempt((n) => n + 1)}>
                      <RotateCw className="h-4 w-4" aria-hidden />
                      Try again
                    </Button>
                  )}
                  <Button variant="secondary" className="min-h-11" disabled={saving} onClick={() => save(a)}>
                    <Download className="h-4 w-4" aria-hidden />
                    Download
                  </Button>
                </div>
              </div>
            )}
            {state.status === "ready" && width > 0 && (
              <div ref={content} className="flex w-max min-w-full flex-col items-center" style={{ gap, padding: gap }}>
                {state.sizes.map((size, i) => (
                  <PdfPage
                    key={i}
                    doc={state.doc}
                    number={i + 1}
                    size={size}
                    width={width}
                    root={scroller}
                    onRef={onRef}
                  />
                ))}
              </div>
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
