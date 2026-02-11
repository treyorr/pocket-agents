import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
	CollectionRow,
	CreateCollectionInput,
	FileRow,
	SearchResult,
} from "../../engine/shared/types";
import { apiDelete, apiGet, apiPost, apiUpload } from "../lib/api";
import { queryKeys } from "../lib/query-keys";

function errorMessage(error: unknown): string | null {
	if (!error) return null;
	return error instanceof Error ? error.message : String(error);
}

export function useCollections() {
	const query = useQuery({
		queryKey: queryKeys.collections,
		queryFn: () => apiGet<CollectionRow[]>("/collections"),
	});
	return {
		collections: query.data ?? [],
		loading: query.isLoading,
		error: errorMessage(query.error),
		refetch: query.refetch,
	};
}

export function useCollection(id: string | undefined) {
	const query = useQuery({
		queryKey: queryKeys.collection(id),
		queryFn: () => apiGet<CollectionRow>(`/collections/${id}`),
		enabled: Boolean(id),
	});
	return {
		collection: query.data ?? null,
		loading: query.isLoading,
		error: errorMessage(query.error),
		refetch: query.refetch,
	};
}

export function useCreateCollection() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: (input: CreateCollectionInput) =>
			apiPost<CollectionRow>("/collections", input),
		onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.collections }),
	});
	return {
		create: async (input: CreateCollectionInput) => {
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

export function useDeleteCollection() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: (id: string) => apiDelete(`/collections/${id}`),
		onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.collections }),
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

export function useCollectionDocuments(collectionId: string | undefined) {
	const query = useQuery({
		queryKey: queryKeys.collectionDocuments(collectionId),
		queryFn: () => apiGet<FileRow[]>(`/collections/${collectionId}/documents`),
		enabled: Boolean(collectionId),
	});
	return {
		documents: query.data ?? [],
		loading: query.isLoading,
		error: errorMessage(query.error),
		refetch: query.refetch,
	};
}

export function useUploadDocument() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: ({
			collectionId,
			file,
		}: {
			collectionId: string;
			file: File;
		}) => {
			const fd = new FormData();
			fd.append("file", file);
			fd.append("collection_id", collectionId);
			return apiUpload<FileRow>("/files", fd);
		},
		onSuccess: () => {
			qc.invalidateQueries({ queryKey: queryKeys.collections });
		},
	});
	return {
		upload: async (collectionId: string, file: File) => {
			try {
				return await mutation.mutateAsync({ collectionId, file });
			} catch {
				return null;
			}
		},
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}

export function useDeleteDocument() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: (fileId: string) => apiDelete(`/files/${fileId}`),
		onSuccess: () => {
			qc.invalidateQueries({ queryKey: queryKeys.collections });
		},
	});
	return {
		remove: async (fileId: string) => {
			try {
				await mutation.mutateAsync(fileId);
				return true;
			} catch {
				return false;
			}
		},
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}

export function useSearchCollection() {
	const mutation = useMutation({
		mutationFn: ({
			collectionId,
			query,
			top_k,
		}: {
			collectionId: string;
			query: string;
			top_k?: number;
		}) =>
			apiPost<{ results: SearchResult[] }>(
				`/collections/${collectionId}/search`,
				{ query, top_k: top_k ?? 5 },
			),
	});
	return {
		search: async (collectionId: string, query: string, topK?: number) => {
			try {
				return await mutation.mutateAsync({ collectionId, query, top_k: topK });
			} catch {
				return null;
			}
		},
		results: mutation.data?.results ?? [],
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
		reset: mutation.reset,
	};
}
