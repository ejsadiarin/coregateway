import { useSyncExternalStore } from "react";
import { onlineManager } from "@tanstack/react-query";
import { queryClient } from "@/contexts/query-context";
import { apiBaseUrl } from "@/lib/api";
import { Reach } from "@/lib/reach";

const reach = new Reach({
  base: apiBaseUrl,
  origin: typeof window === "undefined" ? "http://localhost" : window.location.origin,
  isOnline: () => onlineManager.isOnline(),
  isVisible: () => document.visibilityState === "visible",
});

// watchReach starts watching, once, before the first read (main.tsx).
export function watchReach(): void {
  window.fetch = reach.watch(window.fetch.bind(window));
  onlineManager.subscribe(reach.reset);
  // CORE is back: load again what failed meanwhile, so nothing old is left on
  // the page once the mark is gone.
  reach.subscribe(() => {
    if (reach.isDown()) return;
    void queryClient.invalidateQueries({ predicate: (q) => q.state.status === "error" || q.state.fetchFailureCount > 0 });
  });
}

// useCantReach is whether CORE has stopped answering while the device is
// online (lib/reach.ts).
export function useCantReach(): boolean {
  return useSyncExternalStore(reach.subscribe, reach.isDown);
}
