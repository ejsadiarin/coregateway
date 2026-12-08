import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle } from "lucide-react";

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
      {s.last_error && (
        <div role="status" className="rounded-lg border border-dashed border-border px-3 py-2">
          <p className="font-medium">The vault's last problem</p>
          <p className="mt-1 whitespace-pre-line text-muted-foreground">{s.last_error}</p>
        </div>
      )}
    </div>
  );
}
