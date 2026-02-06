/**
 * React hooks for Agents API — list, get, create, update, delete.
 * Uses simple useState/useEffect; no heavy data-fetching library needed.
 */

import { useCallback, useEffect, useState } from "react";
import type {
	AgentRow,
	CreateAgentInput,
	UpdateAgentInput,
} from "../../engine/shared/types";
import { apiDelete, apiGet, apiPatch, apiPost } from "../lib/api";

// ── List all agents ─────────────────────────────────────────

export function useAgents() {
	const [agents, setAgents] = useState<AgentRow[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	const refresh = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			const data = await apiGet<AgentRow[]>("/agents");
			setAgents(data);
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		refresh();
	}, [refresh]);

	return { agents, loading, error, refresh };
}

// ── Get a single agent by ID ────────────────────────────────

export function useAgent(id: string | undefined) {
	const [agent, setAgent] = useState<AgentRow | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	const refresh = useCallback(async () => {
		if (!id) return;
		setLoading(true);
		setError(null);
		try {
			const data = await apiGet<AgentRow>(`/agents/${id}`);
			setAgent(data);
		} catch (e) {
			setError(e instanceof Error ? e.message : String(e));
		} finally {
			setLoading(false);
		}
	}, [id]);

	useEffect(() => {
		refresh();
	}, [refresh]);

	return { agent, loading, error, refresh };
}

// ── Create agent ────────────────────────────────────────────

export function useCreateAgent() {
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const create = useCallback(async (input: CreateAgentInput) => {
		setLoading(true);
		setError(null);
		try {
			const agent = await apiPost<AgentRow>("/agents", input);
			return agent;
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			setError(msg);
			return null;
		} finally {
			setLoading(false);
		}
	}, []);

	return { create, loading, error };
}

// ── Update agent ────────────────────────────────────────────

export function useUpdateAgent() {
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const update = useCallback(async (id: string, input: UpdateAgentInput) => {
		setLoading(true);
		setError(null);
		try {
			const agent = await apiPatch<AgentRow>(`/agents/${id}`, input);
			return agent;
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			setError(msg);
			return null;
		} finally {
			setLoading(false);
		}
	}, []);

	return { update, loading, error };
}

// ── Delete agent ────────────────────────────────────────────

export function useDeleteAgent() {
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const remove = useCallback(async (id: string) => {
		setLoading(true);
		setError(null);
		try {
			await apiDelete(`/agents/${id}`);
			return true;
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			setError(msg);
			return false;
		} finally {
			setLoading(false);
		}
	}, []);

	return { remove, loading, error };
}
