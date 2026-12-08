import { apiBaseUrl } from "@/lib/api";

// The page vault (coreban#60): an admin's pages mirrored, both ways, as
// Markdown files in a folder on the homelab's disk, which the
// coreban-vault-worker keeps. One account at a time; the setting lives on
// the server.

const vaultUrl = `${apiBaseUrl}/api/coreban/vault`;

export const pageVaultKey = ["kanban", "vault"] as const;

export interface PageVaultStatus {
  // Whether your pages are mirrored to the vault.
  mirroring: boolean;
  // Whether another account's are: only one account holds the vault.
  held_elsewhere: boolean;
  worker_running: boolean;
  worker_seen_at: string | null;
  // How many of your pages have a file in the vault.
  pages: number;
  last_error: string | null;
  last_error_at: string | null;
}

async function answer(res: Response, op: string): Promise<PageVaultStatus> {
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(typeof body?.error === "string" ? body.error : `Error ${op}: ${res.status}`);
  }
  return res.json();
}

export async function fetchPageVault(): Promise<PageVaultStatus> {
  return answer(await fetch(vaultUrl, { credentials: "include", cache: "no-store" }), "reading the vault");
}

export async function setPageVault(mirror: boolean): Promise<PageVaultStatus> {
  const res = await fetch(vaultUrl, {
    method: "PUT",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mirror }),
  });
  return answer(res, "changing the vault");
}
