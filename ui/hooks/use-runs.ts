/**
 * React hooks for Runs API — list, get, events, approve, reject.
 * Uses TanStack Query for caching, invalidation, and request state.
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { EventRow, RunRow } from "../../engine/shared/types";
import { apiDelete, apiGet, apiPost } from "../lib/api";
import { queryKeys } from "../lib/query-keys";

function errorMessage(error: unknown): string | null {
	if (!error) return null;
	return error instanceof Error ? error.message : String(error);
}

// ── List all runs ───────────────────────────────────────────

export function useRuns() {
	const query = useQuery({
		queryKey: queryKeys.runs,
		queryFn: () => apiGet<RunRow[]>("/runs"),
		refetchInterval: 5_000, // poll for status changes
	});

	return {
		runs: query.data ?? [],
		loading: query.isLoading,
		error: errorMessage(query.error),
		refresh: query.refetch,
	};
}

// ── Get a single run ────────────────────────────────────────

export function useRun(id: string | undefined) {
	const query = useQuery({
		queryKey: queryKeys.run(id),
		queryFn: () => apiGet<RunRow>(`/runs/${id}`),
		enabled: Boolean(id),
		refetchInterval: 3_000,
	});

	return {
		run: query.data ?? null,
		loading: query.isLoading,
		error: errorMessage(query.error),
		refresh: query.refetch,
	};
}

// ── Run events (timeline) ───────────────────────────────────

export function useRunEvents(runId: string | undefined) {
	const query = useQuery({
		queryKey: queryKeys.runEvents(runId),
		queryFn: () => apiGet<EventRow[]>(`/runs/${runId}/events`),
		enabled: Boolean(runId),
		refetchInterval: 3_000,
	});

	return {
		events: query.data ?? [],
		loading: query.isLoading,
		error: errorMessage(query.error),
		refresh: query.refetch,
	};
}

// ── List runs for agent ─────────────────────────────────────

export function useAgentRuns(agentId: string | undefined) {
	const query = useQuery({
		queryKey: queryKeys.agentRuns(agentId),
		queryFn: () => apiGet<RunRow[]>(`/agents/${agentId}/runs`),
		enabled: Boolean(agentId),
		refetchInterval: 5_000,
	});

	return {
		runs: query.data ?? [],
		loading: query.isLoading,
		error: errorMessage(query.error),
		refresh: query.refetch,
	};
}

// ── Approve a run ───────────────────────────────────────────

export function useApproveRun() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: ({
			runId,
			payload_json,
		}: { runId: string; payload_json?: Record<string, unknown> }) =>
			apiPost<RunRow>(`/runs/${runId}/approve`, { payload_json }),
		onSuccess: (_data, variables) => {
			queryClient.invalidateQueries({ queryKey: queryKeys.runs });
			queryClient.invalidateQueries({
				queryKey: queryKeys.run(variables.runId),
			});
			queryClient.invalidateQueries({
				queryKey: queryKeys.runEvents(variables.runId),
			});
		},
	});

	const approve = async (
		runId: string,
		payload_json?: Record<string, unknown>,
	) => {
		try {
			return await mutation.mutateAsync({ runId, payload_json });
		} catch {
			return null;
		}
	};

	return {
		approve,
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}

// ── Reject a run ────────────────────────────────────────────

export function useRejectRun() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: ({
			runId,
			reason,
		}: { runId: string; reason?: string }) =>
			apiPost<RunRow>(`/runs/${runId}/reject`, { reason }),
		onSuccess: (_data, variables) => {
			queryClient.invalidateQueries({ queryKey: queryKeys.runs });
			queryClient.invalidateQueries({
				queryKey: queryKeys.run(variables.runId),
			});
			queryClient.invalidateQueries({
				queryKey: queryKeys.runEvents(variables.runId),
			});
		},
	});

	const reject = async (runId: string, reason?: string) => {
		try {
			return await mutation.mutateAsync({ runId, reason });
		} catch {
			return null;
		}
	};

	return {
		reject,
		loading: mutation.isPending,
		error: errorMessage(mutation.error),
	};
}

// ── Delete a run ────────────────────────────────────────────

export function useDeleteRun() {
	const queryClient = useQueryClient();
	const mutation = useMutation({
		mutationFn: (id: string) => apiDelete(`/runs/${id}`),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: queryKeys.runs });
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
