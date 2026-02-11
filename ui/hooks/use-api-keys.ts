import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
	ApiKeyCreated,
	ApiKeyPublic,
	CreateApiKeyInput,
} from "../../engine/shared/types";
import { apiDelete, apiGet, apiPost } from "../lib/api";
import { queryKeys } from "../lib/query-keys";

function errorMessage(error: unknown): string | null {
	if (!error) return null;
	return error instanceof Error ? error.message : String(error);
}

export function useApiKeys() {
	const query = useQuery({
		queryKey: queryKeys.apiKeys,
		queryFn: () => apiGet<ApiKeyPublic[]>("/admin/keys"),
	});
	return {
		keys: query.data ?? [],
		loading: query.isLoading,
		error: errorMessage(query.error),
		refetch: query.refetch,
	};
}

export function useCreateApiKey() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: (input: CreateApiKeyInput) =>
			apiPost<ApiKeyCreated>("/admin/keys", input),
		onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.apiKeys }),
	});
	return {
		create: async (input: CreateApiKeyInput) => {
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

export function useDeleteApiKey() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: (id: string) => apiDelete(`/admin/keys/${id}`),
		onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.apiKeys }),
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
