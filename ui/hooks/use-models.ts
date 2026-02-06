/**
 * React hooks for Models API — list available models for use in agent creation.
 */

import { useCallback, useEffect, useState } from "react";
import type { ModelRow } from "../../engine/shared/types";
import { apiGet } from "../lib/api";

export function useModels() {
	const [models, setModels] = useState<ModelRow[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	const refresh = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			const data = await apiGet<ModelRow[]>("/models");
			setModels(data);
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		refresh();
	}, [refresh]);

	/** Only chat-type models (used by agent chat_model_id) */
	const chatModels = models.filter((m) => m.type === "chat");

	return { models, chatModels, loading, error, refresh };
}
