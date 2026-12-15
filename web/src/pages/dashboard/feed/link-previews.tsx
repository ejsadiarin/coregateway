import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MessageSquareText, Play } from "lucide-react";
import {
  fetchLinkPreview,
  linkPreviewKey,
  previewTargets,
  subredditOf,
  thumbnailUrl,
  type LinkTarget,
} from "@/lib/link-preview";
import { cn } from "@/lib/utils";

// LinkPreviews shows a card under a note for each YouTube or Reddit link in
// its text. A preview read once stays on the device (last-seen data); one
// that can't be read, offline or not, is the link's words, never an empty
// box or a broken picture.
export function LinkPreviews({ text, className }: { text: string; className?: string }) {
  const targets = useMemo(() => previewTargets(text), [text]);
  if (targets.length === 0) return null;
  return (
    <div className={cn("mt-2 grid max-w-xs gap-2", className)}>
      {targets.map((t) => (
        <LinkPreviewCard key={t.site === "youtube" ? t.id : t.url} target={t} />
      ))}
    </div>
  );
}

const card =
  "block overflow-hidden rounded-lg border border-border bg-muted/30 text-left no-underline transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function LinkPreviewCard({ target }: { target: LinkTarget }) {
  const { data } = useQuery({
    queryKey: linkPreviewKey(target),
    queryFn: () => fetchLinkPreview(target),
    // What a link is about rarely changes: read it again after a week.
    staleTime: 7 * 24 * 60 * 60 * 1000,
    retry: 1,
  });
  // A thumbnail neither on the device nor reachable shows as words.
  const [noThumb, setNoThumb] = useState(false);

  if (target.site === "youtube") {
    const title = data?.title ?? "YouTube video";
    return (
      <a href={target.url} target="_blank" rel="noopener noreferrer nofollow" className={card} aria-label={`${title}, on YouTube`}>
        {!noThumb && (
          <div className="relative aspect-video w-full bg-muted">
            <img
              src={thumbnailUrl(target.id)}
              alt={title}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              width={320}
              height={180}
              className="h-full w-full object-cover"
              onError={() => setNoThumb(true)}
            />
            <span className="absolute inset-0 grid place-items-center" aria-hidden>
              <span className="grid h-10 w-10 place-items-center rounded-full bg-black/60 text-white">
                <Play className="ml-0.5 h-5 w-5 fill-current" />
              </span>
            </span>
          </div>
        )}
        <div className="flex items-start gap-2 px-2.5 py-2">
          {noThumb && <Play className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />}
          <div className="min-w-0">
            <p className="line-clamp-2 text-sm font-medium leading-snug text-foreground">{title}</p>
            <p className="truncate text-xs text-muted-foreground">
              YouTube{data?.author ? ` · ${data.author}` : ""}
            </p>
          </div>
        </div>
      </a>
    );
  }

  const subreddit = data?.subreddit ?? subredditOf(target.url);
  return (
    <a href={target.url} target="_blank" rel="noopener noreferrer nofollow" className={cn(card, "flex items-start gap-2 px-2.5 py-2")}>
      <MessageSquareText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <div className="min-w-0">
        <p className="truncate text-xs text-muted-foreground">
          Reddit{subreddit ? ` · r/${subreddit}` : ""}
          {data?.author ? ` · u/${data.author}` : ""}
        </p>
        <p className="line-clamp-3 text-sm font-medium leading-snug text-foreground">{data?.title ?? "Reddit post"}</p>
      </div>
    </a>
  );
}
