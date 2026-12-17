import { useEffect, type ReactNode } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { PersistQueryClientProvider } from "@tanstack/react-query-persist-client";
import { useAuth } from "@/contexts/auth-context";
import { lastSeenPersister, queryClient } from "@/contexts/query-context";
import { LAST_SEEN_VERSION, keepsLastSeen, queriesToDrop } from "@/lib/last-seen";
import { refreshPickers } from "@/hooks/use-budget";

// LastSeenProvider gives the dashboard its QueryClient, restoring the
// signed-in account's last-seen data from the device first and keeping it
// as reads land. Keyed by account, so one account never restores into
// another's.
export function LastSeenProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  // The same bound on the live cache: reads outside the newest keys of
  // their family, or past the account's size, leave memory too, not only
  // the copy kept on the device (coregateway#100).
  useEffect(() => {
    if (!user) return;
    // Only reads kept as last-seen data count (Feed searches and budget
    // batches have short lives of their own), and a read a page is showing
    // is never dropped from under it.
    const trim = () => {
      const kept = queryClient.getQueryCache().getAll().filter((q) => keepsLastSeen(q.queryKey));
      const drop = queriesToDrop(kept);
      if (drop.size > 0) {
        queryClient.removeQueries({ predicate: (q) => drop.has(q.queryHash) && q.getObserversCount() === 0 });
      }
    };
    const first = setTimeout(trim, 10_000);
    const timer = setInterval(trim, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [user]);
  if (!user) return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  return (
    <PersistQueryClientProvider
      key={user.id}
      client={queryClient}
      persistOptions={{
        persister: lastSeenPersister(user.id),
        maxAge: Infinity,
        buster: LAST_SEEN_VERSION,
        dehydrateOptions: {
          shouldDehydrateQuery: (q) => q.state.status === "success" && keepsLastSeen(q.queryKey),
          // Writes live in the Outbox queue (ADR-0009), not here.
          shouldDehydrateMutation: () => false,
        },
      }}
      // What the device kept shows at once, but it is never taken as fresh:
      // a change made just before the app closed (sent, or made on another
      // device) is read again as soon as there is a connection. The budget
      // categories and tags are read whether or not a page shows them, so
      // they are on the device for the next offline record.
      onSuccess={() => {
        // A read already on its way is left to land, not sent again.
        void queryClient.invalidateQueries({ predicate: (q) => keepsLastSeen(q.queryKey) }, { cancelRefetch: false });
        refreshPickers(queryClient);
      }}
    >
      {children}
    </PersistQueryClientProvider>
  );
}
