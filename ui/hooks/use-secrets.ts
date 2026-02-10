/**
 * React hooks for Secrets API — list, create, delete.
 * Uses TanStack Query for caching and invalidation.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { CreateSecretInput, SecretRow } from "../../engine/shared/types";
import { apiGet, apiPost } from "../lib/api";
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
	const [deleteError, setDeleteError] = useState<string | null>(null);
	const mutation = useMutation({
		mutationFn: async (id: string) => {
			const res = await fetch(`/api/secrets/${id}`, { method: "DELETE" });
			if (!res.ok) {
				const body = await res.json().catch(() => ({ error: res.statusText }));
				if (res.status === 409 && body.models) {
					throw new Error(
						`This key is in use by: ${(body.models as string[]).join(", ")}. Unlink it from these models first.`,
					);
				}
				throw new Error(body.error || res.statusText);
			}
			return res.json();
		},
		onSuccess: () => {
			setDeleteError(null);
			queryClient.invalidateQueries({ queryKey: queryKeys.secrets });
		},
	});

	const remove = async (id: string) => {
		try {
			setDeleteError(null);
			await mutation.mutateAsync(id);
			return true;
		} catch (e) {
			setDeleteError(e instanceof Error ? e.message : String(e));
			return false;
		}
	};

	return {
		remove,
		loading: mutation.isPending,
		error: deleteError ?? errorMessage(mutation.error),
	};
}
