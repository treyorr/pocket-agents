import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CreateProviderKeyInput, ProviderKeyRow } from "../../engine/shared/types";
import { apiDelete, apiGet, apiPost } from "../lib/api";
import { queryKeys } from "../lib/query-keys";

function errorMessage(error: unknown): string | null {
	if (!error) return null;
	return error instanceof Error ? error.message : String(error);
}

export function useProviderKeys() {
	const query = useQuery({
		queryKey: queryKeys.providerKeys,
		queryFn: () => apiGet<ProviderKeyRow[]>("/provider-keys"),
	});
	return {
		providerKeys: query.data ?? [],
		loading: query.isLoading,
		error: errorMessage(query.error),
		refetch: query.refetch,
	};
}

export function useCreateProviderKey() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: (input: CreateProviderKeyInput) =>
			apiPost<{ keyId: string }>("/provider-keys", input),
		onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.providerKeys }),
	});
	return {
		create: async (input: CreateProviderKeyInput) => {
			try {
				return await mutation.mutateAsync(input);
			} catch {
				return null;
			}
		},
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}

export function useDeleteProviderKey() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: (id: string) => apiDelete(`/provider-keys/${id}`),
		onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.providerKeys }),
	});
	return {
		remove: async (id: string) => {
			try {
				await mutation.mutateAsync(id);
				return true;
			} catch {
				return false;
			}
		},
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}
