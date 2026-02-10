/**
 * React hooks for Tools API — list, get, create, delete, test, agent tools.
 * Uses TanStack Query for caching, invalidation, and request state.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
	CreateToolInput,
	ToolRow,
	ToolTestResult,
	UpdateToolInput,
} from "../../engine/shared/types";
import { apiDelete, apiGet, apiPatch, apiPost } from "../lib/api";
import { queryKeys } from "../lib/query-keys";

function errorMessage(error: unknown): string | null {
	if (!error) return null;
	return error instanceof Error ? error.message : String(error);
}

// ── List all tools ──────────────────────────────────────────

export function useTools() {
	const query = useQuery({
		queryKey: queryKeys.tools,
		queryFn: () => apiGet<ToolRow[]>("/tools"),
	});

	return {
		tools: query.data ?? [],
		loading: query.isLoading,
		error: errorMessage(query.error),
		refresh: query.refetch,
	};
}

// ── Get a single tool by ID ─────────────────────────────────

export function useTool(id: string | undefined) {
	const query = useQuery({
		queryKey: queryKeys.tool(id),
		queryFn: () => apiGet<ToolRow>(`/tools/${id}`),
		enabled: Boolean(id),
	});

	return {
		tool: query.data ?? null,
		loading: query.isLoading,
		error: errorMessage(query.error),
		refresh: query.refetch,
	};
}

// ── Create tool ─────────────────────────────────────────────

export function useCreateTool() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: (input: CreateToolInput) => apiPost<ToolRow>("/tools", input),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.tools });
		},
	});

	const create = async (input: CreateToolInput) => {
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

// ── Delete tool ─────────────────────────────────────────────

export function useDeleteTool() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: (id: string) => apiDelete(`/tools/${id}`),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.tools });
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

// ── Update tool ─────────────────────────────────────────────

export function useUpdateTool() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: ({ id, data }: { id: string; data: UpdateToolInput }) =>
			apiPatch<ToolRow>(`/tools/${id}`, data),
		onSuccess: (tool) => {
			queryClient.invalidateQueries({ queryKey: queryKeys.tools });
			queryClient.invalidateQueries({ queryKey: queryKeys.tool(tool.id) });
		},
	});

	const update = async (id: string, data: UpdateToolInput) => {
		try {
			return await mutation.mutateAsync({ id, data });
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

// ── Test tool (playground) ──────────────────────────────────

export function useTestTool() {
	const mutation = useMutation({
		mutationFn: ({
			toolId,
			parameters,
		}: {
			toolId: string;
			parameters: Record<string, unknown>;
		}) => apiPost<ToolTestResult>(`/tools/${toolId}/test`, { parameters }),
	});

	const test = async (toolId: string, parameters: Record<string, unknown>) => {
		try {
			return await mutation.mutateAsync({ toolId, parameters });
		} catch {
			return null;
		}
	};

	return {
		test,
		result: mutation.data ?? null,
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
		reset: mutation.reset,
	};
}

// ── Agent tools (list, attach, detach) ──────────────────────

export function useAgentTools(agentId: string | undefined) {
	const query = useQuery({
		queryKey: queryKeys.agentTools(agentId),
		queryFn: () => apiGet<ToolRow[]>(`/agents/${agentId}/tools`),
		enabled: Boolean(agentId),
	});

	return {
		tools: query.data ?? [],
		loading: query.isLoading,
		error: errorMessage(query.error),
		refresh: query.refetch,
	};
}

export function useAttachTool() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: ({ agentId, toolId }: { agentId: string; toolId: string }) =>
			apiPost(`/agents/${agentId}/tools`, { tool_id: toolId }),
		onSuccess: (_data, variables) => {
			queryClient.invalidateQueries({
				queryKey: queryKeys.agentTools(variables.agentId),
			});
		},
	});

	const attach = async (agentId: string, toolId: string) => {
		try {
			await mutation.mutateAsync({ agentId, toolId });
			return true;
		} catch {
			return false;
		}
	};

	return {
		attach,
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}

export function useDetachTool() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: ({ agentId, toolId }: { agentId: string; toolId: string }) =>
			apiDelete(`/agents/${agentId}/tools/${toolId}`),
		onSuccess: (_data, variables) => {
			queryClient.invalidateQueries({
				queryKey: queryKeys.agentTools(variables.agentId),
			});
		},
	});

	const detach = async (agentId: string, toolId: string) => {
		try {
			await mutation.mutateAsync({ agentId, toolId });
			return true;
		} catch {
			return false;
		}
	};

	return {
		detach,
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}
