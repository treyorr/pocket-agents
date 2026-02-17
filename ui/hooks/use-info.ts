import { useQuery } from "@tanstack/react-query";
import type { InfoResponse } from "../../engine/shared/types";
import { apiGet } from "../lib/api";
import { queryKeys } from "../lib/query-keys";

function errorMessage(error: unknown): string | null {
	if (!error) return null;
	return error instanceof Error ? error.message : String(error);
}

export function useInfo() {
	const query = useQuery({
		queryKey: queryKeys.info,
		queryFn: () => apiGet<InfoResponse>("/info"),
	});

	return {
		info: query.data ?? null,
		loading: query.isLoading,
		error: errorMessage(query.error),
		refetch: query.refetch,
	};
}
