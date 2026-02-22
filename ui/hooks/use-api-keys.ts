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
		queryFn: () => apiGet<ApiKeyPublic[]>("/admin/api-keys"),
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
			apiPost<ApiKeyCreated>("/admin/api-keys", input),
		onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.apiKeys }),
	});
	return {
		create: (input: CreateApiKeyInput) => mutation.mutateAsync(input),
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}

export function useDeleteApiKey() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: (id: string) => apiDelete(`/admin/api-keys/${id}`),
		onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.apiKeys }),
	});
	return {
		remove: (id: string) => mutation.mutateAsync(id),
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}
