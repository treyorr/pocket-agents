/**
 * React hooks for Models API — list, create, delete.
 * Uses TanStack Query for caching and invalidation.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CreateModelInput, ModelRow } from "../../engine/shared/types";
import { apiDelete, apiGet, apiPost } from "../lib/api";
import { queryKeys } from "../lib/query-keys";

function errorMessage(error: unknown): string | null {
	if (!error) return null;
	return error instanceof Error ? error.message : String(error);
}

export function useModels() {
	const query = useQuery({
		queryKey: queryKeys.models,
		queryFn: () => apiGet<ModelRow[]>("/models"),
	});

	/** Only chat-type models (used by agent chat_model_id) */
	const models = query.data ?? [];
	const chatModels = models.filter((m) => m.type === "chat");

	return {
		models,
		chatModels,
		loading: query.isLoading,
		error: errorMessage(query.error),
		refresh: query.refetch,
	};
}

export function useCreateModel() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: (input: CreateModelInput) =>
			apiPost<ModelRow>("/models", input),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.models });
		},
	});

	const create = async (input: CreateModelInput) => {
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

export function useDeleteModel() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: (id: string) => apiDelete(`/models/${id}`),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.models });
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
