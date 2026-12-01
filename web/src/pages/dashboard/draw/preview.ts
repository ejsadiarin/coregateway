import { snapshotToScene, type LoadedScene } from "@/pages/dashboard/draw/engine";

// A board's preview (coredraw ADR-0002): a small PNG of its drawing, made
// here from the scene each save sends, so a save from the Outbox queue or
// a merge carries a preview of what coredraw then holds. It is drawn in
// light; a dark theme shows it through the canvas's ink filter.

// The most a preview may take. coredraw takes up to 256 KiB; this is far
// less, so a device can keep its cards' previews offline (PREVIEWS_KEPT).
export const MAX_PREVIEW_BYTES = 48 * 1024;

// The preview's longest side, in pixels: a card's thumbnail at 2x and some.
export const PREVIEW_SIZE = 320;

export type RenderPreview = (scene: LoadedScene) => Promise<Blob>;

const toBase64 = async (blob: Blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

// previewFor is a save's preview: base64 PNG, or "" (coredraw clears the
// preview) when nothing is drawn or it can't be made small enough. A card
// then shows its placeholder rather than an older drawing.
export async function previewFor(snapshot: unknown, version: number, render: RenderPreview): Promise<string> {
  const scene = snapshotToScene(snapshot, version);
  const elements = scene.elements.filter((el) => !el.isDeleted);
  if (elements.length === 0) return "";
  try {
    const blob = await render({ ...scene, elements });
    if (blob.size > MAX_PREVIEW_BYTES) return "";
    return await toBase64(blob);
  } catch {
    return "";
  }
}

// renderPreview draws a scene as Excalidraw exports it, on the board's own
// background in light mode, at most PREVIEW_SIZE on its longest side.
export const renderPreview: RenderPreview = async ({ elements, appState, files }) => {
  const { exportToBlob } = await import("@excalidraw/excalidraw");
  return exportToBlob({
    elements,
    appState: { ...appState, exportBackground: true, exportWithDarkMode: false },
    files,
    mimeType: "image/png",
    maxWidthOrHeight: PREVIEW_SIZE,
    exportPadding: 16,
  });
};
