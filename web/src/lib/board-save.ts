import { apiBaseUrl } from "@/lib/api";
import { sendBoardSave, type BoardSaveBody } from "@/pages/dashboard/draw/scene-merge";

// One JSON request to the gateway; status is undefined for a network error.
export async function call(method: string, path: string, body?: unknown): Promise<{ status?: number; body?: unknown }> {
  try {
    const res = await fetch(`${apiBaseUrl}${path}`, {
      method,
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  } catch {
    return {};
  }
}

// saveBoardMerging saves a board, merging with what coredraw holds while
// it refuses an old revision (coredraw ADR-0001). Each save carries a
// preview of the scene it sends, merged or not (coredraw ADR-0002).
// Excalidraw is loaded only now, when a board is saved: from its editor, or
// by the Outbox queue on whatever page is open.
export async function saveBoardMerging(path: string, body: BoardSaveBody) {
  const [{ reconcileElements }, { previewFor, renderPreview }] = await Promise.all([
    import("@excalidraw/excalidraw"),
    import("@/pages/dashboard/draw/preview"),
  ]);
  return sendBoardSave(body, {
    put: async (b) => {
      const preview = await previewFor(b.snapshot, b.snapshot_version, renderPreview);
      return call("PUT", path, { ...b, preview });
    },
    get: () => call("GET", path),
    reconcile: (local, remote) =>
      reconcileElements(
        local as Parameters<typeof reconcileElements>[0],
        remote as Parameters<typeof reconcileElements>[1],
        {} as Parameters<typeof reconcileElements>[2],
      ),
  });
}
