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

export function useTools() {
	const query = useQuery({
		queryKey: queryKeys.tools,
		queryFn: () => apiGet<ToolRow[]>("/tools"),
	});
	return {
		tools: query.data ?? [],
		loading: query.isLoading,
		error: errorMessage(query.error),
		refetch: query.refetch,
	};
}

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
		refetch: query.refetch,
	};
}

export function useCreateTool() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: (input: CreateToolInput) => apiPost<ToolRow>("/tools", input),
		onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.tools }),
	});
	return {
		create: async (input: CreateToolInput) => {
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

export function useUpdateTool() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: ({ id, data }: { id: string; data: UpdateToolInput }) =>
			apiPatch<ToolRow>(`/tools/${id}`, data),
		onSuccess: (tool) => {
			qc.invalidateQueries({ queryKey: queryKeys.tools });
			qc.invalidateQueries({ queryKey: queryKeys.tool(tool.id) });
		},
	});
	return {
		update: async (id: string, data: UpdateToolInput) => {
			try {
				return await mutation.mutateAsync({ id, data });
			} catch {
				return null;
			}
		},
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}

export function useDeleteTool() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: (id: string) => apiDelete(`/tools/${id}`),
		onSuccess: () => qc.invalidateQueries({ queryKey: queryKeys.tools }),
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
	return {
		test: async (toolId: string, parameters: Record<string, unknown>) => {
			try {
				return await mutation.mutateAsync({ toolId, parameters });
			} catch {
				return null;
			}
		},
		result: mutation.data ?? null,
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
		reset: mutation.reset,
	};
}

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
		refetch: query.refetch,
	};
}

export function useAttachTool() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: ({ agentId, toolId }: { agentId: string; toolId: string }) =>
			apiPost(`/agents/${agentId}/tools`, { tool_id: toolId }),
		onSuccess: (_data, variables) => {
			qc.invalidateQueries({
				queryKey: queryKeys.agentTools(variables.agentId),
			});
		},
	});
	return {
		attach: async (agentId: string, toolId: string) => {
			try {
				await mutation.mutateAsync({ agentId, toolId });
				return true;
			} catch {
				return false;
			}
		},
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}

export function useDetachTool() {
	const qc = useQueryClient();
	const mutation = useMutation({
		mutationFn: ({ agentId, toolId }: { agentId: string; toolId: string }) =>
			apiDelete(`/agents/${agentId}/tools/${toolId}`),
		onSuccess: (_data, variables) => {
			qc.invalidateQueries({
				queryKey: queryKeys.agentTools(variables.agentId),
			});
		},
	});
	return {
		detach: async (agentId: string, toolId: string) => {
			try {
				await mutation.mutateAsync({ agentId, toolId });
				return true;
			} catch {
				return false;
			}
		},
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}
