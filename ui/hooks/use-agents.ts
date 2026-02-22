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

export function useAgents() {
	const query = useQuery({
		queryKey: queryKeys.agents,
		queryFn: () => apiGet<AgentRow[]>("/agents"),
	});
	return {
		agents: query.data ?? [],
		loading: query.isLoading,
		error: errorMessage(query.error),
		refetch: query.refetch,
	};
}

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
		refetch: query.refetch,
	};
}

export function useCreateAgent() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: (input: CreateAgentInput) =>
			apiPost<AgentRow>("/agents", input),
		onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.agents }),
	});
	return {
		create: (input: CreateAgentInput) => mutation.mutateAsync(input),
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}

export function useUpdateAgent() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: ({ id, input }: { id: string; input: UpdateAgentInput }) =>
			apiPatch<AgentRow>(`/agents/${id}`, input),
		onSuccess: (_data, variables) => {
			qc.invalidateQueries({ queryKey: queryKeys.agents });
			qc.invalidateQueries({ queryKey: queryKeys.agent(variables.id) });
		},
	});
	return {
		update: (id: string, input: UpdateAgentInput) =>
			mutation.mutateAsync({ id, input }),
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}

export function useDeleteAgent() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: (id: string) => apiDelete(`/agents/${id}`),
		onSuccess: (_data, id) => {
			qc.invalidateQueries({ queryKey: queryKeys.agents });
			qc.invalidateQueries({ queryKey: queryKeys.agent(id) });
		},
	});
	return {
		remove: (id: string) => mutation.mutateAsync(id),
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}
