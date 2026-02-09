/**
 * React hooks for API Key management — list, create, revoke.
 * Uses TanStack Query for caching and invalidation.
 */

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

// ── List all API keys ───────────────────────────────────────

export function useApiKeys() {
	const query = useQuery({
		queryKey: queryKeys.apiKeys,
		queryFn: () => apiGet<ApiKeyPublic[]>("/admin/keys"),
	});

	return {
		keys: query.data ?? [],
		loading: query.isLoading,
		error: errorMessage(query.error),
		refresh: query.refetch,
	};
}

// ── Create API key ──────────────────────────────────────────

export function useCreateApiKey() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: (input: CreateApiKeyInput) =>
			apiPost<ApiKeyCreated>("/admin/keys", input),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.apiKeys });
		},
	});

	const create = async (input: CreateApiKeyInput) => {
		try {
			return await mutation.mutateAsync(input);
		} catch {
			return null;
		}
	};

	return {
		create,
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}

// ── Revoke API key ──────────────────────────────────────────

export function useRevokeApiKey() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: (id: string) => apiDelete(`/admin/keys/${id}`),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.apiKeys });
		},
	});

	const revoke = async (id: string) => {
		try {
			await mutation.mutateAsync(id);
			return true;
		} catch {
			return false;
		}
	};

	return {
		revoke,
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}
