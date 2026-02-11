import { useQuery } from "@tanstack/react-query";
import type { EventRow, RunRow } from "../../engine/shared/types";
import { apiGet } from "../lib/api";
import { queryKeys } from "../lib/query-keys";

function errorMessage(error: unknown): string | null {
	if (!error) return null;
	return error instanceof Error ? error.message : String(error);
}

export function useRuns() {
	const query = useQuery({
		queryKey: queryKeys.runs,
		queryFn: () => apiGet<RunRow[]>("/runs"),
	});
	return {
		runs: query.data ?? [],
		loading: query.isLoading,
		error: errorMessage(query.error),
		refetch: query.refetch,
	};
}

export function useRun(id: string | undefined) {
	const query = useQuery({
		queryKey: queryKeys.run(id),
		queryFn: () => apiGet<RunRow>(`/runs/${id}`),
		enabled: Boolean(id),
	});
	return {
		run: query.data ?? null,
		loading: query.isLoading,
		error: errorMessage(query.error),
		refetch: query.refetch,
	};
}

export function useRunEvents(runId: string | undefined) {
	const query = useQuery({
		queryKey: queryKeys.runEvents(runId),
		queryFn: () => apiGet<EventRow[]>(`/runs/${runId}/events`),
		enabled: Boolean(runId),
	});
	return {
		events: query.data ?? [],
		loading: query.isLoading,
		error: errorMessage(query.error),
		refetch: query.refetch,
	};
}
