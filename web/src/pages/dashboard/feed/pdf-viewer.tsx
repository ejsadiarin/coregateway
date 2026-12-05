import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Download, FileText, Loader2, Maximize2, RotateCw, X, ZoomIn, ZoomOut } from "lucide-react";
import { getDocument, GlobalWorkerOptions, InvalidPDFException, PasswordException } from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { Attachment } from "@/lib/attachments";
import { PDFJS_ASSETS_MOUNT } from "@/lib/pdf-assets";
import { Button } from "@/components/ui/button";
import { useSave } from "./use-save";

// The Feed's PDF viewer (#140): a PDF attached to a note, read in the app
// instead of downloaded. pdf.js draws each page to a canvas as it nears
// the screen, the same on every phone and desktop (Chrome on Android shows
// no PDF inline). This module is loaded only when a PDF is first opened.

// One worker, bundled by Vite as a plain .js chunk (nginx serves .mjs as
// application/octet-stream, which a module worker refuses), kept for
// every PDF opened while the app is open.
GlobalWorkerOptions.workerPort = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), {
  type: "module",
});

// How far zoom goes, as a multiple of fitting the screen's width.
const ZOOMS = [1, 1.5, 2, 3];
// Safari refuses a canvas over 16,777,216 pixels; a page drawn sharper
// than that is drawn at the most it allows.
const MAX_CANVAS_AREA = 16_000_000;
// Space around and between pages, in CSS pixels, and the widest a page is
// fitted to on a wide screen.
const GAP = 12;
const MAX_FIT = 900;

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
// PDF holds a few canvases at most).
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
  const [near, setNear] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const height = Math.round((width * size.height) / size.width);

  useEffect(() => {
    const el = holder.current;
    if (!el || !root) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { root, rootMargin: "150% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [root]);

  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    if (!near || width <= 0) {
      el.replaceChildren();
      setDrawn(false);
      return;
    }
    let cancelled = false;
    let task: { cancel(): void } | undefined;
    doc.getPage(number).then(
      (page) => {
        if (cancelled) return;
        const dpr = window.devicePixelRatio || 1;
        const sharp = (width * dpr) / size.width;
        const scale = Math.min(sharp, Math.sqrt(MAX_CANVAS_AREA / (size.width * size.height)));
        const viewport = page.getViewport({ scale });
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
            setDrawn(true);
          },
          () => {}, // cancelled, or a page pdf.js couldn't draw: it stays blank
        );
      },
      () => {},
    );
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [doc, number, near, width, size.width, size.height]);

  return (
    <div
      ref={(el) => onRef(number, el)}
      role="img"
      aria-label={`Page ${number}`}
      className="relative mx-auto shrink-0 bg-white shadow-md"
      style={{ width, height }}
    >
      <div ref={holder} className="absolute inset-0" />
      {!drawn && (
        <span className="absolute inset-0 flex items-center justify-center text-neutral-400">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
        </span>
      )}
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
  const [zoom, setZoom] = useState(0);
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

  // Zooming keeps the same place in the document in view.
  const scrollFraction = useRef<number | null>(null);
  const zoomTo = (z: number) => {
    if (scroller) scrollFraction.current = scroller.scrollTop / Math.max(1, scroller.scrollHeight);
    setZoom(z);
  };
  useLayoutEffect(() => {
    if (!scroller || scrollFraction.current === null) return;
    scroller.scrollTop = scrollFraction.current * scroller.scrollHeight;
    scrollFraction.current = null;
  }, [zoom, scroller]);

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

  const width = Math.round(fit * ZOOMS[zoom]);
  const count = state.status === "ready" ? state.doc.numPages : 0;
  const iconButton = "h-11 w-11 text-white hover:bg-white/10 hover:text-white disabled:opacity-40";

  return (
    <DialogPrimitive.Root open onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-neutral-900" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          onKeyDown={(e) => {
            if ((e.key === "+" || e.key === "=") && zoom < ZOOMS.length - 1) zoomTo(zoom + 1);
            if (e.key === "-" && zoom > 0) zoomTo(zoom - 1);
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
                  onClick={() => zoomTo(zoom - 1)}
                  disabled={zoom === 0}
                  aria-label="Zoom out"
                >
                  <ZoomOut className="h-5 w-5" aria-hidden />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className={iconButton}
                  onClick={() => zoomTo(zoom + 1)}
                  disabled={zoom === ZOOMS.length - 1}
                  aria-label="Zoom in"
                >
                  <ZoomIn className="h-5 w-5" aria-hidden />
                </Button>
                {zoom > 0 && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className={iconButton}
                    onClick={() => zoomTo(0)}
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
            className="min-h-0 flex-1 overflow-auto overscroll-contain pb-[env(safe-area-inset-bottom)]"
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
              <div className="flex w-max min-w-full flex-col items-center" style={{ gap: GAP, padding: GAP }}>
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
