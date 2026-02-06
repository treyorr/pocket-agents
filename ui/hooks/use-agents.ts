/**
 * React hooks for Agents API — list, get, create, update, delete.
 * Uses TanStack Query for caching, invalidation, and request state.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
	AgentRow,
	CreateAgentInput,
	UpdateAgentInput,
} from "../../engine/shared/types";
import { apiDelete, apiGet, apiPatch, apiPost } from "../lib/api";
import { queryKeys } from "../lib/query-keys";

function errorMessage(error: unknown): string | null {
	if (!error) return null;
	return error instanceof Error ? error.message : String(error);
}

// ── List all agents ─────────────────────────────────────────

export function useAgents() {
	const query = useQuery({
		queryKey: queryKeys.agents,
		queryFn: () => apiGet<AgentRow[]>("/agents"),
	});

	return {
		agents: query.data ?? [],
		loading: query.isLoading,
		error: errorMessage(query.error),
		refresh: query.refetch,
	};
}

// ── Get a single agent by ID ────────────────────────────────

export function useAgent(id: string | undefined) {
	const query = useQuery({
		queryKey: queryKeys.agent(id),
		queryFn: () => apiGet<AgentRow>(`/agents/${id}`),
		enabled: Boolean(id),
	});

	return {
		agent: query.data ?? null,
		loading: query.isLoading,
		error: errorMessage(query.error),
		refresh: query.refetch,
	};
}

// ── Create agent ────────────────────────────────────────────

export function useCreateAgent() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: (input: CreateAgentInput) =>
			apiPost<AgentRow>("/agents", input),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.agents });
		},
	});

	const create = async (input: CreateAgentInput) => {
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

// ── Update agent ────────────────────────────────────────────

export function useUpdateAgent() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: ({ id, input }: { id: string; input: UpdateAgentInput }) =>
			apiPatch<AgentRow>(`/agents/${id}`, input),
		onSuccess: (_data, variables) => {
			queryClient.invalidateQueries({ queryKey: queryKeys.agents });
			queryClient.invalidateQueries({
				queryKey: queryKeys.agent(variables.id),
			});
		},
	});

	const update = async (id: string, input: UpdateAgentInput) => {
		try {
			return await mutation.mutateAsync({ id, input });
		} catch {
			return null;
		}
	};

	return {
		update,
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}

// ── Delete agent ────────────────────────────────────────────

export function useDeleteAgent() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: (id: string) => apiDelete(`/agents/${id}`),
		onSuccess: (_data, id) => {
			queryClient.invalidateQueries({ queryKey: queryKeys.agents });
			queryClient.invalidateQueries({ queryKey: queryKeys.agent(id) });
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
