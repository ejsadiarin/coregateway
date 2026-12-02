import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { ExcalidrawCanvas } from "@/pages/dashboard/draw/excalidraw-canvas";
import { combineScenes } from "@/pages/dashboard/draw/combine";
import {
  snapshotToScene,
  toolForShortcut,
  railToolForCanvasTool,
  DEFAULT_APP_STATE,
  DEFAULT_DRAW_STYLE,
  type CanvasAdapter,
  type CanvasTool,
  type DrawStyle,
  type LoadedScene,
  type RailToolId,
  type ShapeKind,
  type ShapeToolId,
  isShapeTool,
} from "@/pages/dashboard/draw/engine";
import { DocPane } from "@/pages/dashboard/draw/docpane";
import { DrawSheet } from "@/pages/dashboard/draw/draw-sheet";
import { DrawEditorSkeleton } from "@/pages/dashboard/draw/skeleton";
import {
  HistoryZoomControls,
  IconPalette,
  MobileToolbar,
  StyleBar,
  StyleSheet,
  TopBar,
  ToolRail,
  type PaletteTab,
} from "@/pages/dashboard/draw/editor-ui";
import { usePageTitle } from "@/components/layout/page-title";
import { useToast } from "@/components/ui/toast";
import { setDrawFocus, useDrawFocus } from "@/lib/draw-focus";
import { useIsPhone } from "@/hooks/use-is-phone";
import { canvasTheme, useTheme } from "@/lib/theme";
import { useBoardSync, type SyncEngine } from "@/pages/dashboard/draw/sync";
import { saveStatus } from "@/pages/dashboard/draw/save-status";
import { pushRecent, type RecentInsert } from "@/pages/dashboard/draw/palette-catalog";

function sameStyle(a: DrawStyle, b: DrawStyle): boolean {
  return (
    a.strokeColor === b.strokeColor &&
    a.backgroundColor === b.backgroundColor &&
    a.strokeWidth === b.strokeWidth &&
    a.strokeStyle === b.strokeStyle &&
    a.fillStyle === b.fillStyle &&
    a.opacity === b.opacity
  );
}

const LAST_SHAPE_KEY = "coredraw:last-shape";
const RECENT_KEY = "coredraw:recent-inserts";

function readRecent(): RecentInsert[] {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((r) => (r?.kind === "icon" || r?.kind === "shape") && typeof r.id === "string") : [];
  } catch {
    return [];
  }
}

// The tools whose new elements take the style bar.
const STYLED_TOOLS = new Set<RailToolId>(["draw", "text", "arrow", "line", "rectangle", "ellipse", "diamond"]);

function readLastShape(): ShapeToolId {
  try {
    const v = localStorage.getItem(LAST_SHAPE_KEY);
    if (v && isShapeTool(v as RailToolId)) return v as ShapeToolId;
  } catch {
    // Storage blocked: start from the rectangle.
  }
  return "rectangle";
}

export default function DrawPage() {
  const { boardId } = useParams<{ boardId?: string }>();
  // A board just made without a title opens ready to name (#111).
  const location = useLocation();
  const navigate = useNavigate();
  const [editTitleOnOpen, setEditTitleOnOpen] = useState(
    () => (location.state as { nameIt?: boolean } | null)?.nameIt === true,
  );
  // Once read, so a reload doesn't open the title again.
  useEffect(() => {
    if (editTitleOnOpen)
      navigate(
        { pathname: location.pathname, search: location.search, hash: location.hash },
        { replace: true, state: null },
      );
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The insert palette starts closed; `/` is the fast path to icon search.
  const [paletteOpen, setPaletteOpen] = useState(false);
  // Shapes come first; `/` still opens straight onto icon search (#118).
  const [paletteTab, setPaletteTab] = useState<PaletteTab>("shapes");
  const [recent, setRecent] = useState<RecentInsert[]>(readRecent);
  const remember = useCallback((item: RecentInsert) => {
    setRecent((list) => {
      const next = pushRecent(list, item);
      try {
        localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // Storage blocked: kept for this visit.
      }
      return next;
    });
  }, []);
  // Bumped when `/` is pressed so the palette's search refocuses even when the
  // panel is already open. A phone tap opens the palette without focusing.
  const [paletteFocusNonce, setPaletteFocusNonce] = useState(0);
  const [paletteAutoFocus, setPaletteAutoFocus] = useState(true);
  // Phones open with the notes pane closed so the canvas gets the screen, and
  // close it again if the viewport shrinks to phone width while it is open.
  const isPhone = useIsPhone();
  // Desktops open the notes pane only for a board that has notes (#116);
  // decided once the board loads.
  const [docOpen, setDocOpen] = useState(false);
  const [styleOpen, setStyleOpen] = useState(false);
  useEffect(() => {
    if (!isPhone) return;
    setDocOpen(false);
    setStyleOpen(false);
  }, [isPhone]);

  // Phones show at most one panel as a bottom sheet over the canvas.
  const openPhoneSheet = useCallback((sheet: "palette" | "style" | "notes" | null) => {
    setPaletteOpen(sheet === "palette");
    setStyleOpen(sheet === "style");
    setDocOpen(sheet === "notes");
  }, []);
  const [activeTool, setActiveTool] = useState<RailToolId | null>("select");
  const activeToolRef = useRef<RailToolId | null>("select");
  // The shape the Shapes button arms on its next tap: the last one used,
  // remembered on this device.
  const [lastShape, setLastShape] = useState<ShapeToolId>(readLastShape);
  const rememberShape = useCallback((shape: ShapeToolId) => {
    setLastShape(shape);
    try {
      localStorage.setItem(LAST_SHAPE_KEY, shape);
    } catch {
      // Storage blocked: it's remembered for this visit only.
    }
  }, []);
  const [style, setStyle] = useState<DrawStyle>(DEFAULT_DRAW_STYLE);
  const styleRef = useRef<DrawStyle>(DEFAULT_DRAW_STYLE);
  const [scene, setScene] = useState<LoadedScene | null>(null);
  // Bumped on every load so the canvas remounts (Excalidraw only reads
  // initialData on mount).
  const [loadEpoch, setLoadEpoch] = useState(0);
  const [zoom, setZoom] = useState(1);
  const zoomRef = useRef(1);
  const [history, setHistory] = useState({ undo: false, redo: false });
  const historyRef = useRef(history);
  const [pen, setPen] = useState({ detected: false, active: false });
  // Whether anything is selected, so export can offer the selection alone.
  const [hasSelection, setHasSelection] = useState(false);
  const hasSelectionRef = useRef(false);
  const penRef = useRef(pen);
  // The paper theme is the only light workspace; the canvas follows it live.
  const [themeId] = useTheme();
  const drawTheme = canvasTheme(themeId);
  const reduceMotion = useReducedMotion();
  const focus = useDrawFocus();
  const focusRef = useRef(focus);
  focusRef.current = focus;

  const adapterRef = useRef<CanvasAdapter | null>(null);

  // The engine bridge the sync controller talks to. Stable identity so the
  // controller can hold it; `capture` reads the live canvas through the
  // adapter, `apply` drops a loaded snapshot into state for the canvas to mount
  // with.
  const engineRef = useRef<SyncEngine>({
    capture: () => adapterRef.current?.toSnapshot() ?? null,
    apply: (snapshot, version) => {
      setScene(snapshotToScene(snapshot, version));
      setLoadEpoch((epoch) => epoch + 1);
    },
    merge: (snapshot, version) => {
      const adapter = adapterRef.current;
      if (!adapter) return false;
      adapter.mergeScene(snapshot, version);
      return true;
    },
    combine: combineScenes,
  });

  const sync = useBoardSync(boardId, engineRef.current);
  const { meta, updateDoc, scheduleSave, reloadLatest, rename } = sync;
  const { showToast } = useToast();
  const handleRename = useCallback(
    (title: string) => {
      rename(title).catch(() => showToast("Couldn't rename this board.", "error"));
    },
    [rename, showToast],
  );
  usePageTitle(meta?.title);
  // The title opens in edit once, as the board first shows: a later reload
  // of the board (Retry, Reload latest) doesn't open it again.
  useEffect(() => {
    if (meta && editTitleOnOpen) setEditTitleOnOpen(false);
  }, [meta, editTitleOnOpen]);
  const notesDecidedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!meta || notesDecidedFor.current === meta.id) return;
    notesDecidedFor.current = meta.id;
    if (!isPhone) setDocOpen(meta.doc.trim() !== "");
  }, [meta, isPhone]);

  // Only arm a save when the scene actually differs from the last known state
  // (the adapter owns that judgement; it also refreshes the rail highlight).
  const syncHistory = useCallback(() => {
    const next = adapterRef.current?.historyState();
    if (!next) return;
    if (next.undo !== historyRef.current.undo || next.redo !== historyRef.current.redo) {
      historyRef.current = next;
      setHistory(next);
    }
  }, []);

  // Excalidraw updates its footer buttons during the same change tick, so the
  // first read still sees the old disabled state. Re-read after the commit.
  const queueHistorySync = useCallback(() => {
    syncHistory();
    requestAnimationFrame(syncHistory);
  }, [syncHistory]);

  const onCanvasChange = useCallback(() => {
    const adapter = adapterRef.current;
    if (!adapter) return;
    // Change events also fire for pan/zoom/selection and every pointer move.
    // Only touch React state when the tool, style or zoom really moved.
    const tool = adapter.activeRailTool();
    if (tool !== activeToolRef.current) {
      activeToolRef.current = tool;
      setActiveTool(tool);
      if (isShapeTool(tool)) rememberShape(tool);
    }
    const next = adapter.currentStyle();
    if (!sameStyle(next, styleRef.current)) {
      styleRef.current = next;
      setStyle(next);
    }
    const nextZoom = adapter.currentZoom();
    if (nextZoom !== zoomRef.current) {
      zoomRef.current = nextZoom;
      setZoom(nextZoom);
    }
    const nextPen = adapter.penState();
    if (nextPen.detected !== penRef.current.detected || nextPen.active !== penRef.current.active) {
      penRef.current = nextPen;
      setPen(nextPen);
    }
    const selected = adapter.hasSelection();
    if (selected !== hasSelectionRef.current) {
      hasSelectionRef.current = selected;
      setHasSelection(selected);
    }
    if (adapter.noteSceneChange()) {
      queueHistorySync();
      scheduleSave();
    }
  }, [scheduleSave, queueHistorySync, rememberShape]);

  // The canvas may mount after the network load resolves; keep its adapter so
  // the page can drive the canvas through it.
  const onAdapterReady = useCallback((adapter: CanvasAdapter) => {
    adapterRef.current = adapter;
    const nextHistory = adapter.historyState();
    historyRef.current = nextHistory;
    setHistory(nextHistory);
    const nextZoom = adapter.currentZoom();
    zoomRef.current = nextZoom;
    setZoom(nextZoom);
    const nextPen = adapter.penState();
    penRef.current = nextPen;
    setPen(nextPen);
  }, []);

  const handleSelectTool = useCallback((id: CanvasTool) => {
    const adapter = adapterRef.current;
    adapter?.setTool(id);
    // A style panel left open belongs to the tool before: switching closes it.
    setStyleOpen(false);
    const railTool = railToolForCanvasTool(id);
    activeToolRef.current = railTool;
    setActiveTool(railTool);
    if (isShapeTool(railTool)) rememberShape(railTool);
    if (adapter) {
      const next = adapter.currentStyle();
      styleRef.current = next;
      setStyle(next);
    }
  }, [rememberShape]);

  const handleStyleChange = useCallback((patch: Partial<DrawStyle>) => {
    const next = { ...styleRef.current, ...patch };
    styleRef.current = next;
    setStyle(next);
    adapterRef.current?.applyStyle(next);
  }, []);

  // Inserting from the phone palette closes the sheet so the owner sees the
  // element land on the canvas. The desktop palette stays open for repeat use.
  const closePhonePalette = useCallback(() => {
    if (isPhone) setPaletteOpen(false);
  }, [isPhone]);

  const handlePickIcon = useCallback(
    (iconId: string) => {
      adapterRef.current?.insertIcon(iconId);
      remember({ kind: "icon", id: iconId });
      closePhonePalette();
    },
    [closePhonePalette, remember],
  );

  const handlePickShape = useCallback(
    (kind: ShapeKind) => {
      adapterRef.current?.insertShape(kind);
      remember({ kind: "shape", id: kind });
      closePhonePalette();
    },
    [closePhonePalette, remember],
  );

  const handlePickTemplate = useCallback(
    (templateId: string) => {
      adapterRef.current?.insertTemplate(templateId);
      closePhonePalette();
    },
    [closePhonePalette],
  );

  const titleRef = useRef("");
  titleRef.current = meta?.title ?? "";
  const handleExport = useCallback((format: "png" | "svg", selection: boolean) => {
    void adapterRef.current?.exportImage(format, { title: titleRef.current, selection });
  }, []);

  // Tidy styles says what it changed and offers it back (#110).
  const handleNormalize = useCallback(() => {
    const adapter = adapterRef.current;
    if (!adapter) return;
    const changed = adapter.normalizeBoard();
    if (changed === 0) {
      showToast("Every element already has the tidy style.");
      return;
    }
    queueHistorySync();
    // Undo takes back the restyle only while it is still the last edit;
    // after another edit it would undo that one instead.
    const tidied = adapter.sceneVersion();
    showToast(`Restyled ${changed} ${changed === 1 ? "element" : "elements"}`, "info", {
      label: "Undo",
      onClick: () => {
        const current = adapterRef.current;
        if (!current || current.sceneVersion() !== tidied) {
          showToast("The board changed since: use Undo in the editor instead.");
          return;
        }
        current.undo();
        queueHistorySync();
      },
    });
  }, [showToast, queueHistorySync]);

  const syncZoom = useCallback(() => {
    const next = adapterRef.current?.currentZoom();
    if (next === undefined) return;
    zoomRef.current = next;
    setZoom(next);
  }, []);

  const handleUndo = useCallback(() => {
    adapterRef.current?.undo();
    queueHistorySync();
  }, [queueHistorySync]);

  const handleRedo = useCallback(() => {
    adapterRef.current?.redo();
    queueHistorySync();
  }, [queueHistorySync]);

  const handleZoomIn = useCallback(() => {
    adapterRef.current?.zoomIn();
    syncZoom();
  }, [syncZoom]);

  const handleZoomOut = useCallback(() => {
    adapterRef.current?.zoomOut();
    syncZoom();
  }, [syncZoom]);

  const handleResetZoom = useCallback(() => {
    adapterRef.current?.resetZoom();
    syncZoom();
  }, [syncZoom]);

  const handleZoomToFit = useCallback(() => {
    adapterRef.current?.zoomToFit();
    syncZoom();
  }, [syncZoom]);

  const handleTogglePenMode = useCallback(() => {
    const next = { ...penRef.current, active: !penRef.current.active };
    penRef.current = next;
    setPen(next);
    adapterRef.current?.setPenMode(next.active);
  }, []);

  // eraser.io-style keyboard: `/` opens icon search, and bare tool keys
  // (v/h/d/e/t/r/o/a/l/f) select the matching tool. Bound on the window in the
  // capture phase so it preempts Excalidraw's own document-capture handler —
  // Excalidraw binds `d` to the diamond, we want it to draw.
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el?.isContentEditable) return;

      // Focus mode (#115): `\` toggles it; Esc leaves it once nothing on
      // the canvas would take the Esc (a selection, a drawing tool).
      if (e.key === "\\" && !isPhone) {
        e.preventDefault();
        e.stopPropagation();
        setDrawFocus(!focusRef.current);
        return;
      }
      if (e.key === "Escape" && focusRef.current && !isPhone) {
        // An Esc closing a menu or dialog is that menu's, not focus mode's.
        if (e.defaultPrevented || el?.closest('[role="menu"], [role="dialog"], [role="alertdialog"], [role="listbox"]')) return;
        const adapter = adapterRef.current;
        const tool = activeToolRef.current;
        if (!adapter?.hasSelection() && !(tool && STYLED_TOOLS.has(tool))) setDrawFocus(false);
        return;
      }

      if (e.key === "/") {
        e.preventDefault();
        e.stopPropagation();
        setPaletteTab("icons");
        setPaletteAutoFocus(true);
        if (isPhone) openPhoneSheet("palette");
        else setPaletteOpen(true);
        setPaletteFocusNonce((n) => n + 1);
        return;
      }

      if (e.shiftKey) return;
      const tool = toolForShortcut(e.key);
      if (!tool) return;
      e.preventDefault();
      e.stopPropagation();
      handleSelectTool(tool);
    }
    window.addEventListener("keydown", onKeyDown, { capture: true });
    return () => window.removeEventListener("keydown", onKeyDown, { capture: true });
  }, [handleSelectTool, isPhone, openPhoneSheet]);

  if (sync.phase === "loading") {
    return <DrawEditorSkeleton />;
  }

  if (sync.phase === "error" || !meta) {
    return (
      <div className="flex h-full min-h-[500px] items-center justify-center p-6">
        <div className="max-w-sm text-center">
          <h2 className="text-lg font-semibold">Couldn't open this board</h2>
          <p className="mt-2 text-sm text-muted-foreground">{sync.loadError || "Unknown error"}</p>
          {boardId && (
            <button
              type="button"
              onClick={reloadLatest}
              className="mt-4 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
            >
              Retry
            </button>
          )}
        </div>
      </div>
    );
  }

  const paletteProps = {
    open: paletteOpen,
    tab: paletteTab,
    focusNonce: paletteFocusNonce,
    focusOnOpen: paletteAutoFocus,
    onTabChange: setPaletteTab,
    onClose: () => setPaletteOpen(false),
    onPickIcon: handlePickIcon,
    onPickShape: handlePickShape,
    onPickTemplate: handlePickTemplate,
    recent,
  };

  // Saves go through the Outbox queue (ADR-0009): offline they wait on
  // this device, and a save another device overtook is merged, not lost.
  const { saveState, failure } = sync;
  const status = saveStatus(saveState, failure, meta.revision);

  return (
    <div
      data-draw-editor
      className="flex h-full min-h-0 flex-col max-md:touch-manipulation max-md:overscroll-none md:min-h-[500px]"
    >
      <TopBar
        title={meta.title}
        onRename={handleRename}
        editTitleOnOpen={editTitleOnOpen}
        saveLabel={status.label}
        saveLabelShort={status.short}
        saveTooltip={status.tooltip}
        saveState={saveState}
        docOpen={docOpen}
        onToggleDoc={() => {
          if (isPhone) openPhoneSheet(docOpen ? null : "notes");
          else setDocOpen((open) => !open);
        }}
        paletteOpen={paletteOpen}
        onTogglePalette={() => {
          setPaletteAutoFocus(true);
          setPaletteOpen((open) => !open);
        }}
        onExport={handleExport}
        focus={focus}
        onToggleFocus={() => setDrawFocus(!focus)}
        hasSelection={hasSelection}
        onNormalize={handleNormalize}
        canUndo={history.undo}
        canRedo={history.redo}
        onUndo={handleUndo}
        onRedo={handleRedo}
      />

      <div className="flex min-h-0 flex-1">
        <ToolRail
          activeTool={activeTool}
          lastShape={lastShape}
          onSelectTool={handleSelectTool}
          paletteOpen={paletteOpen}
          paletteTab={paletteTab}
          onOpenPalette={(tab) => {
            setPaletteTab(tab);
            setPaletteAutoFocus(true);
            if (isPhone) openPhoneSheet("palette");
            else setPaletteOpen(true);
          }}
          penDetected={pen.detected}
          penMode={pen.active}
          onTogglePenMode={handleTogglePenMode}
        />
        {!isPhone && (
          <AnimatePresence initial={false}>
            {paletteOpen && (
              <motion.div
                key="palette"
                className="shrink-0"
                initial={reduceMotion ? false : { opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduceMotion ? { opacity: 1 } : { opacity: 0, x: -8 }}
                transition={{ duration: reduceMotion ? 0 : 0.2, ease: "easeOut" }}
              >
                <IconPalette {...paletteProps} />
              </motion.div>
            )}
          </AnimatePresence>
        )}
        <div className="relative min-h-0 min-w-0 flex-1">
          <ExcalidrawCanvas
            key={`${meta.id}:${loadEpoch}`}
            initialScene={scene ?? { elements: [], appState: DEFAULT_APP_STATE, files: {} }}
            onAdapterReady={onAdapterReady}
            onChange={onCanvasChange}
            theme={drawTheme}
          />

          {!isPhone && (
            <StyleBar
              style={style}
              onChange={handleStyleChange}
              applies={hasSelection || (activeTool !== null && STYLED_TOOLS.has(activeTool))}
            />
          )}

          <HistoryZoomControls
            canUndo={history.undo}
            canRedo={history.redo}
            zoom={zoom}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onZoomIn={handleZoomIn}
            onZoomOut={handleZoomOut}
            onResetZoom={handleResetZoom}
            onZoomToFit={handleZoomToFit}
          />

        </div>
        {!isPhone && (
          <AnimatePresence initial={false}>
            {docOpen && (
              <motion.div
                key="notes"
                className="shrink-0"
                initial={reduceMotion ? false : { opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduceMotion ? { opacity: 1 } : { opacity: 0, x: 8 }}
                transition={{ duration: reduceMotion ? 0 : 0.2, ease: "easeOut" }}
              >
                <DocPane doc={meta.doc} onChange={updateDoc} />
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </div>
      <MobileToolbar
        activeTool={activeTool}
        lastShape={lastShape}
        onSelectTool={handleSelectTool}
        paletteOpen={paletteOpen}
        onTogglePalette={() => {
          setPaletteAutoFocus(false);
          openPhoneSheet(paletteOpen ? null : "palette");
        }}
        styleOpen={styleOpen}
        styleColor={style.strokeColor}
        onOpenStyle={() => openPhoneSheet(styleOpen ? null : "style")}
        penDetected={pen.detected}
        penMode={pen.active}
        onTogglePenMode={handleTogglePenMode}
        zoom={zoom}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onResetZoom={handleResetZoom}
        onZoomToFit={handleZoomToFit}
      />

      {isPhone && (
        <>
          <DrawSheet
            open={paletteOpen}
            onOpenChange={setPaletteOpen}
            title="Insert"
            description="Search and insert icons, shapes and templates."
            className="h-[78dvh]"
          >
            <IconPalette {...paletteProps} sheet />
          </DrawSheet>
          <DrawSheet
            open={styleOpen}
            onOpenChange={setStyleOpen}
            title="Style"
            description="Stroke, fill and opacity for selected and new elements."
          >
            <StyleSheet
              style={style}
              onChange={handleStyleChange}
              onArrange={hasSelection ? (move) => adapterRef.current?.arrange(move) : undefined}
            />
          </DrawSheet>
          <DrawSheet
            open={docOpen}
            onOpenChange={setDocOpen}
            title="Board notes"
            description="Board notes in markdown."
            className="h-[78dvh]"
          >
            <DocPane sheet doc={meta.doc} onChange={updateDoc} />
          </DrawSheet>
        </>
      )}
    </div>
  );
}
