/**
 * React hooks for Secrets API — list, create, delete.
 * Uses TanStack Query for caching and invalidation.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CreateSecretInput, SecretRow } from "../../engine/shared/types";
import { apiDelete, apiGet, apiPost } from "../lib/api";
import { queryKeys } from "../lib/query-keys";

function errorMessage(error: unknown): string | null {
	if (!error) return null;
	return error instanceof Error ? error.message : String(error);
}

export function useSecrets() {
	const query = useQuery({
		queryKey: queryKeys.secrets,
		queryFn: () => apiGet<SecretRow[]>("/secrets"),
	});

	return {
		secrets: query.data ?? [],
		loading: query.isLoading,
		error: errorMessage(query.error),
		refresh: query.refetch,
	};
}

export function useCreateSecret() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: (input: CreateSecretInput) =>
			apiPost<SecretRow>("/secrets", input),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.secrets });
		},
	});

	const create = async (input: CreateSecretInput) => {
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

export function useDeleteSecret() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: (id: string) => apiDelete(`/secrets/${id}`),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.secrets });
		},
	});

	const remove = async (id: string) => {
		try {
			await mutation.mutateAsync(id);
			return true;
		} catch {
			return false;
		}
	};

	return {
		remove,
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}
