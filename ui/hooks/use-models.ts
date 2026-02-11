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
	return {
		models: query.data ?? [],
		loading: query.isLoading,
		error: errorMessage(query.error),
		refetch: query.refetch,
	};
}

export function useCreateModel() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: (input: CreateModelInput) =>
			apiPost<{ modelId: string }>("/models", input),
		onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.models }),
	});
	return {
		create: async (input: CreateModelInput) => {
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

export function useDeleteModel() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: (id: string) => apiDelete(`/models/${id}`),
		onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.models }),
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
