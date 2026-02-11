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
		refetch: query.refetch,
	};
}

export function useCreateSecret() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: (input: CreateSecretInput) =>
			apiPost<{ secretId: string }>("/secrets", input),
		onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.secrets }),
	});
	return {
		create: async (input: CreateSecretInput) => {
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

export function useDeleteSecret() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: (id: string) => apiDelete(`/secrets/${id}`),
		onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.secrets }),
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
