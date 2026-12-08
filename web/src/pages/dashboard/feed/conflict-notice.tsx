import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { GitMerge } from "lucide-react";
import { fetchNoteConflicts, noteConflictsKey } from "@/lib/note-conflicts";
import { pageTitle } from "@/lib/note-page";

// ConflictNotice says when a page is a conflict copy, or has some
// (coreban#61): two edits changed the same lines, so one became the text
// and the other was kept, to copy from and then archive.
export function ConflictNotice({ noteId }: { noteId: string }) {
  const { data = [] } = useQuery({ queryKey: noteConflictsKey, queryFn: fetchNoteConflicts, staleTime: 30_000 });
  const copyOf = data.find((c) => c.copy_id === noteId);
  const copies = data.filter((c) => c.of_id === noteId);
  if (!copyOf && copies.length === 0) return null;
  return (
    <div
      data-testid="conflict-notice"
      className="mt-4 flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-sm"
    >
      <GitMerge className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden />
      {copyOf ? (
        <p>
          This is a conflict copy of{" "}
          <Link to={`/dashboard/feed/pages/${copyOf.of_id}`} className="font-medium underline underline-offset-2">
            another page
          </Link>
          : it was edited in two places at once, and this edit didn't become its text. Copy what you need into that
          page, then archive this copy.
        </p>
      ) : (
        <div className="grid gap-1">
          <p>
            This page was edited in two places at once. The edit that lost is kept as{" "}
            {copies.length === 1 ? "a conflict copy" : `${copies.length} conflict copies`}: copy what you need from it
            here, then archive it.
          </p>
          <ul className="grid gap-0.5">
            {copies.map((c) => (
              <li key={c.copy_id}>
                <Link to={`/dashboard/feed/pages/${c.copy_id}`} className="underline underline-offset-2">
                  {pageTitle(c.first_line) || "Conflict copy"}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
