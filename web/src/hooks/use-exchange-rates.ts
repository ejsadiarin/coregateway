import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FRESH_MS, fetchRates, loadRates, refreshLive, saveRates } from "@/lib/exchange";

const ratesKey = ["exchange", "rates"] as const;

// useExchangeRates starts from the copy saved on this device and refreshes it
// once it is stale. A failed refresh keeps the copy, with isError set.
export function useExchangeRates() {
  return useQuery({
    queryKey: ratesKey,
    queryFn: async ({ signal }) => {
      const series = await fetchRates(loadRates()?.series, signal);
      saveRates(series);
      return series;
    },
    initialData: () => loadRates()?.series,
    initialDataUpdatedAt: () => loadRates()?.fetchedAt,
    staleTime: FRESH_MS,
    refetchInterval: FRESH_MS,
    retry: 1,
    // Offline, try and fail rather than pause, so the page can say so.
    networkMode: "always",
    refetchOnReconnect: true,
  });
}

// useRefreshRates has corefinance fetch live rates now, for this device and
// for the next save. It fails when the live source can't answer; the ECB's
// are read again either way.
export function useRefreshRates() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: refreshLive,
    networkMode: "always",
    onSettled: () => qc.refetchQueries({ queryKey: ratesKey }),
  });
}
