import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Shapes } from "lucide-react";
import { fetchBoardPreview } from "@/lib/draw";
import { previewKey, previewsKey } from "@/lib/outbox-boards";

// A board's preview is kept as last-seen data (ADR-0009) by the revision
// that brought it (coredraw ADR-0002): a new revision is read once, an
// unchanged one never again, and it shows offline.

// BoardPreview is a card's thumbnail of the board's drawing, read only once
// the card is on screen. A board with nothing drawn, or a preview that
// can't load, shows a quiet placeholder instead.
export function BoardPreview({ id, revision }: { id: string; revision: number | null | undefined }) {
  const queryClient = useQueryClient();
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  const [broken, setBroken] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || seen) return;
    if (typeof IntersectionObserver === "undefined") {
      setSeen(true);
      return;
    }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) setSeen(true);
    }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);

  const has = revision !== null && revision !== undefined;
  // Only the board's current preview is kept, none once it has none.
  const dropOtherPreviews = (keep: number | null | undefined) => {
    const current = keep === null || keep === undefined ? null : JSON.stringify(previewKey(id, keep));
    queryClient.removeQueries({
      queryKey: previewsKey(id),
      predicate: (q) => JSON.stringify(q.queryKey) !== current,
    });
  };
  const dropRef = useRef(dropOtherPreviews);
  dropRef.current = dropOtherPreviews;
  useEffect(() => {
    if (!has) dropRef.current(null);
  }, [has]);
  const preview = useQuery({
    queryKey: previewKey(id, revision ?? 0),
    queryFn: async () => {
      const src = await fetchBoardPreview(id);
      dropOtherPreviews(revision);
      return src;
    },
    enabled: seen && has,
    staleTime: Infinity,
    retry: 1,
  });

  useEffect(() => setBroken(false), [preview.data]);
  const src = has && !broken ? preview.data : null;

  return (
    <div
      ref={ref}
      aria-hidden
      data-preview={src ? "image" : "empty"}
      className="h-14 w-20 shrink-0 overflow-hidden rounded-md border border-border bg-muted/50"
    >
      {src ? (
        // The preview is drawn in light; on a dark theme the ink filter
        // shows it as the canvas would (#119), white board and all.
        <div className="draw-ink h-full w-full bg-white">
          <img src={src} alt="" className="h-full w-full object-contain" onError={() => setBroken(true)} />
        </div>
      ) : (
        <div className="flex h-full w-full items-center justify-center">
          <Shapes className="h-5 w-5 text-muted-foreground/40" />
        </div>
      )}
    </div>
  );
}
