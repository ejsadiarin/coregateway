import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import * as api from "@/lib/api";
import type { ApiKey, CreateApiKeyRequest, ScopeCatalog } from "@/types/api";

export function useApiKeys() {
    return useQuery<ApiKey[], Error>({
        queryKey: ["api-keys"],
        queryFn: api.fetchApiKeys,
    });
}

// The scope catalog changes only when the gateway gains a service.
export function useScopeCatalog() {
    return useQuery<ScopeCatalog, Error>({
        queryKey: ["api-keys", "scopes"],
        queryFn: api.fetchScopeCatalog,
        staleTime: Infinity,
    });
}

export function useCreateApiKey() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (data: CreateApiKeyRequest) => api.createApiKey(data),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["api-keys"], exact: true });
        },
    });
}

export function useRevokeApiKey() {
    const queryClient = useQueryClient();
    return useMutation({
        mutationFn: (id: string) => api.revokeApiKey(id),
        onSettled: () => {
            queryClient.invalidateQueries({ queryKey: ["api-keys"], exact: true });
        },
    });
}
