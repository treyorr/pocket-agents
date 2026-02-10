/**
 * React hooks for Collections API — list, get, create, delete, documents, search.
 * Uses TanStack Query for caching and invalidation.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
	CollectionRow,
	CreateCollectionInput,
	FileRow,
	MemoryItemRow,
	SearchResult,
} from "../../engine/shared/types";
import { apiDelete, apiGet, apiPost } from "../lib/api";
import { queryKeys } from "../lib/query-keys";

function errorMessage(error: unknown): string | null {
	if (!error) return null;
	return error instanceof Error ? error.message : String(error);
}

// ── List all collections ────────────────────────────────────

export function useCollections() {
	const query = useQuery({
		queryKey: queryKeys.collections,
		queryFn: () => apiGet<CollectionRow[]>("/collections"),
	});

	return {
		collections: query.data ?? [],
		loading: query.isLoading,
		error: errorMessage(query.error),
		refresh: query.refetch,
	};
}

// ── Get a single collection by ID ───────────────────────────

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
		refresh: query.refetch,
	};
}

// ── Create collection ───────────────────────────────────────

export function useCreateCollection() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: (input: CreateCollectionInput) =>
			apiPost<CollectionRow>("/collections", input),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.collections });
		},
	});

	const create = async (input: CreateCollectionInput) => {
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

// ── Delete collection ───────────────────────────────────────

export function useDeleteCollection() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: (id: string) => apiDelete(`/collections/${id}`),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.collections });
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

// ── Collection documents (files + memory items) ─────────────

interface DocumentsResponse {
	files: FileRow[];
	items: MemoryItemRow[];
}

export function useCollectionDocuments(collectionId: string | undefined) {
	const query = useQuery({
		queryKey: queryKeys.collectionDocuments(collectionId),
		queryFn: () =>
			apiGet<DocumentsResponse>(`/collections/${collectionId}/documents`),
		enabled: Boolean(collectionId),
	});

	return {
		files: query.data?.files ?? [],
		items: query.data?.items ?? [],
		loading: query.isLoading,
		error: errorMessage(query.error),
		refresh: query.refetch,
	};
}

// ── Search collection (RAG) ─────────────────────────────────

interface SearchResponse {
	results: SearchResult[];
}

export function useCollectionSearch(collectionId: string | undefined) {
	const mutation = useMutation({
		mutationFn: (params: { query: string; k?: number }) =>
			apiPost<SearchResponse>(`/collections/${collectionId}/search`, params),
	});

	const search = async (query: string, k = 5) => {
		try {
			const res = await mutation.mutateAsync({ query, k });
			return res.results;
		} catch {
			return null;
		}
	};

	return {
		search,
		results: mutation.data?.results ?? [],
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}

// ── Upload file to collection ───────────────────────────────

export function useUploadFile() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: async ({
			file,
			collectionId,
		}: {
			file: File;
			collectionId: string;
		}) => {
			const formData = new FormData();
			formData.append("file", file);
			formData.append("collection_id", collectionId);

			const res = await fetch("/api/files", {
				method: "POST",
				body: formData,
			});
			if (!res.ok) {
				const body = await res.json().catch(() => ({ error: res.statusText }));
				throw new Error(body.error || res.statusText);
			}
			return res.json() as Promise<FileRow>;
		},
		onSuccess: (_data, variables) => {
			queryClient.invalidateQueries({
				queryKey: queryKeys.collectionDocuments(variables.collectionId),
			});
			queryClient.invalidateQueries({ queryKey: queryKeys.collections });
		},
	});

	const upload = async (file: File, collectionId: string) => {
		try {
			return await mutation.mutateAsync({ file, collectionId });
		} catch {
			return null;
		}
	};

	return {
		upload,
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}

// ── Delete file from collection ─────────────────────────────

export function useDeleteFile() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: (fileId: string) => apiDelete(`/files/${fileId}`),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.collections });
		},
	});

	const remove = async (fileId: string, collectionId: string) => {
		try {
			await mutation.mutateAsync(fileId);
			queryClient.invalidateQueries({
				queryKey: queryKeys.collectionDocuments(collectionId),
			});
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

// ── Retry failed file ingestion ─────────────────────────────

export function useRetryFile() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: (fileId: string) =>
			apiPost<FileRow>(`/files/${fileId}/retry`, {}),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.collections });
		},
	});

	const retry = async (fileId: string, collectionId: string) => {
		try {
			await mutation.mutateAsync(fileId);
			queryClient.invalidateQueries({
				queryKey: queryKeys.collectionDocuments(collectionId),
			});
			return true;
		} catch {
			return false;
		}
	};

	return {
		retry,
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}
