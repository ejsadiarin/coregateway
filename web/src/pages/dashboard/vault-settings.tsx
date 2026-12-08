import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle } from "lucide-react";
import { Link } from "react-router-dom";

import { fetchNoteConflicts, noteConflictsKey } from "@/lib/note-conflicts";
import { pageTitle } from "@/lib/note-page";
import { fetchPageVault, pageVaultKey, setPageVault, type PageVaultStatus } from "@/lib/page-vault";
import { SwitchRow } from "@/pages/dashboard/kanban/kanban-settings";

// VaultSettings is the Vault section of the Settings page, for admins: whether
// your pages are mirrored to the homelab vault (coreban#60). The setting is
// kept on the server, and one account holds the vault at a time.
export function VaultSettings() {
  const queryClient = useQueryClient();
  // Every half minute while open, so the worker's state and its last
  // problem stay current.
  const query = useQuery({ queryKey: pageVaultKey, queryFn: fetchPageVault, refetchInterval: 30_000 });
  const toggle = useMutation({
    mutationFn: (mirror: boolean) => setPageVault(mirror),
    onSuccess: (status) => queryClient.setQueryData(pageVaultKey, status),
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
        id="page-vault"
        label="Mirror my pages to the homelab vault"
        on={s.mirroring}
        disabled={toggle.isPending || (s.held_elsewhere && !s.mirroring)}
        onToggle={() => toggle.mutate(!s.mirroring)}
      >
        {s.held_elsewhere ? (
          "Another account mirrors its pages to the vault. It must turn this off before yours can."
        ) : (
          <>
            Every page is kept as a Markdown file, its attachments beside it, in the vault folder on the homelab, and
            edits made there come back here. A new file there becomes a page; a deleted one archives its page.
          </>
        )}
      </SwitchRow>
      {toggle.isError && (
        <p role="alert" className="text-sm text-destructive">
          {toggle.error.message}
        </p>
      )}
      {s.mirroring && <VaultState status={s} />}
    </div>
  );
}

function VaultState({ status: s }: { status: PageVaultStatus }) {
  // Edits made in Core and in the vault at once that changed the same
  // lines (coreban#61): the one that lost is a conflict copy to look at.
  const conflicts = useQuery({ queryKey: noteConflictsKey, queryFn: fetchNoteConflicts, refetchInterval: 30_000 });
  const copies = conflicts.data ?? [];
  return (
    <div className="flex flex-col gap-2 text-sm" data-testid="vault-state">
      {s.worker_running ? (
        <p className="text-muted-foreground">
          {s.pages === 1 ? "1 page is" : `${s.pages.toLocaleString()} pages are`} in the vault.
        </p>
      ) : (
        <p className="flex items-start gap-2 text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          The vault worker isn't running, so nothing is mirrored until it is back.
        </p>
      )}
      {copies.length > 0 && (
        <div role="status" className="rounded-lg border border-dashed border-amber-500/50 px-3 py-2">
          <p className="font-medium">
            {copies.length === 1 ? "1 conflict copy" : `${copies.length} conflict copies`} to look at
          </p>
          <p className="mt-1 text-muted-foreground">
            A page was edited here and in the vault at once, on the same lines. The edit that lost is kept as a page of
            its own: copy what you need from it, then archive it.
          </p>
          <ul className="mt-1 grid gap-0.5">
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
      {s.last_error && (
        <div role="status" className="rounded-lg border border-dashed border-border px-3 py-2">
          <p className="font-medium">The vault's last problem</p>
          <p className="mt-1 whitespace-pre-line text-muted-foreground">{s.last_error}</p>
        </div>
      )}
    </div>
  );
}
