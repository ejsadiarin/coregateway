import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, FileText, Film, Paperclip, Play } from "lucide-react";
import type { Attachment } from "@/lib/attachments";
import { pageSummary } from "@/lib/note-page";
import { cn } from "@/lib/utils";
import type { Note } from "@/types/feed";

// How a page looks from outside it (coregateway#291).

// PageCover is a page's first picture, or a video's still with a play mark.
export function PageCover({ cover, className, small }: { cover: Attachment; className?: string; small?: boolean }) {
  const video = cover.kind === "video";
  const src = video ? cover.poster_url : cover.url;
  return (
    <span className={cn("relative block overflow-hidden bg-muted", className)} aria-hidden>
      {src ? (
        <img src={src} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
      ) : (
        <span className="grid h-full w-full place-items-center text-muted-foreground">
          {video ? <Film className="h-5 w-5" /> : <FileText className="h-5 w-5" />}
        </span>
      )}
      {video && src && (
        <span className="absolute inset-0 grid place-items-center">
          <span className={cn("grid place-items-center rounded-full bg-black/60 text-white", small ? "h-6 w-6" : "h-10 w-10")}>
            <Play className={small ? "h-3 w-3" : "h-5 w-5"} />
          </span>
        </span>
      )}
    </span>
  );
}

// PageCard is a page in the Feed: its cover, title, where it was saved from,
// the first of its text and how long it is to read. All of it opens the page.
export function PageCard({ note }: { note: Note }) {
  const { title, source, preview, minutes, cover, files } = useMemo(() => pageSummary(note), [note]);
  return (
    <Link
      to={`/dashboard/feed/pages/${note.id}`}
      state={{ back: "Feed" }}
      aria-label={`Open page: ${title}`}
      draggable={false}
      className="group/page block overflow-hidden rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {cover && <PageCover cover={cover} className="aspect-[2/1] max-h-64 w-full rounded-lg" />}
      <span className={cn("grid grid-cols-1 gap-1", cover && "px-1.5 pt-2.5")}>
        {source && <span className="truncate text-xs text-muted-foreground">{source}</span>}
        <span className="line-clamp-3 break-words text-base font-semibold leading-snug tracking-tight">{title}</span>
        {preview && (
          <span className="line-clamp-3 whitespace-pre-line break-words text-sm text-muted-foreground">{preview}</span>
        )}
        <span className="mt-1 flex items-center gap-1.5 text-sm font-medium text-primary group-hover/page:underline">
          <FileText className="h-4 w-4 shrink-0" aria-hidden />
          Open page
          <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
          <span className="ml-auto flex shrink-0 items-center gap-2 text-xs font-normal tabular-nums text-muted-foreground">
            {files > 0 && (
              <span className="flex items-center gap-1">
                <Paperclip className="h-3 w-3" aria-hidden />
                {files} {files === 1 ? "file" : "files"}
              </span>
            )}
            {minutes} min read
          </span>
        </span>
      </span>
    </Link>
  );
}
