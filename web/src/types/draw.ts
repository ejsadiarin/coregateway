// BoardSummary is the list-view shape: identity and freshness, no payload.
export interface BoardSummary {
  id: string;
  title: string;
  revision: number;
  created_at: string;
  updated_at: string;
  // The revision whose save brought the board's preview, read at
  // /boards/{id}/preview; null or absent when it has none (coredraw ADR-0002).
  preview_revision?: number | null;
}

// Board mirrors the coredraw GET /api/coredraw/boards/:id response:
// one diagram canvas plus its side doc, saved and synced together. The
// snapshot is opaque to the server (and to this type) — the canvas engine owns
// its shape.
export interface Board extends BoardSummary {
  snapshot: unknown;
  snapshot_version: number;
  doc: string;
  // When the doc was last edited, on whichever device (coredraw ADR-0001).
  doc_edited_at?: string;
}
