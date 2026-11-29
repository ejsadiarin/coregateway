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
// it refuses an old revision (coredraw ADR-0001). Excalidraw's reconcile
// is loaded only now: a board is only ever saved from its editor.
export async function saveBoardMerging(path: string, body: BoardSaveBody) {
  const { reconcileElements } = await import("@excalidraw/excalidraw");
  return sendBoardSave(body, {
    put: (b) => call("PUT", path, b),
    get: () => call("GET", path),
    reconcile: (local, remote) =>
      reconcileElements(
        local as Parameters<typeof reconcileElements>[0],
        remote as Parameters<typeof reconcileElements>[1],
        {} as Parameters<typeof reconcileElements>[2],
      ),
  });
}
