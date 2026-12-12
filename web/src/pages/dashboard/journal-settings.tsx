import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle } from "lucide-react";
import { Link } from "react-router-dom";

import { fetchJournalStatus, journalKeys, setJournal } from "@/lib/journal";
import { SwitchRow } from "@/pages/dashboard/kanban/kanban-settings";

// JournalSettings is the Journal section of the Settings page, for admins
// (coregateway#177): whether your Obsidian journal shows in Pages. coreban
// reads and writes its folder on the homelab in place; one account holds
// it at a time, and nobody else can read it.
export function JournalSettings() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: journalKeys.status, queryFn: fetchJournalStatus });
  const toggle = useMutation({
    mutationFn: (on: boolean) => setJournal(on),
    onSuccess: (status) => {
      queryClient.setQueryData(journalKeys.status, status);
      if (!status.on) queryClient.removeQueries({ queryKey: journalKeys.all, predicate: (q) => q.queryKey[1] !== "status" });
    },
  });

  if (query.isPending) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (query.isError) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {query.error.message}
      </p>
    );
  }
  const s = query.data;
  return (
    <div className="flex flex-col gap-4">
      <SwitchRow
        id="journal"
        label="Show my journal in Pages"
        on={s.on}
        disabled={toggle.isPending || (s.held_elsewhere && !s.on)}
        onToggle={() => toggle.mutate(!s.on)}
      >
        {s.held_elsewhere
          ? "Another account keeps the journal. It must turn this off before yours can."
          : "Your journal's entries, read and edited straight in their folder on the homelab, with their images from the vault's assets folder. Nothing is copied: Obsidian and Core always show the same files."}
      </SwitchRow>
      {toggle.isError && (
        <p role="alert" className="text-sm text-destructive">
          {toggle.error.message}
        </p>
      )}
      {s.on &&
        (s.available ? (
          <p className="text-sm text-muted-foreground">
            {s.entries === 1 ? "1 entry" : `${s.entries.toLocaleString()} entries`} in the journal.{" "}
            <Link to="/dashboard/feed/pages?view=journal" className="underline underline-offset-2">
              Open it
            </Link>
          </p>
        ) : (
          <p className="flex items-start gap-2 text-sm text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
            coreban can't see the journal's folder, so it can't be read until the folder is mounted.
          </p>
        ))}
    </div>
  );
}
