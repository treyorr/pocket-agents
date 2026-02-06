/**
 * AgentsPage — lists all agents as cards with a "Create Agent" button.
 * The create button opens a right-side drawer (Sheet) for agent creation.
 */

import { Bot, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import type { CreateAgentInput, ModelRow } from "../../engine/shared/types";
import { AgentCard } from "../components/agents/agent-card";
import { CreateAgentDrawer } from "../components/agents/create-agent-drawer";
import { Button } from "../components/ui/button";
import { Skeleton } from "../components/ui/skeleton";
import { useAgents, useCreateAgent } from "../hooks/use-agents";
import { useModels } from "../hooks/use-models";

export function AgentsPage() {
	const { agents, loading, error, refresh } = useAgents();
	const { models } = useModels();
	const { create, loading: creating } = useCreateAgent();
	const [drawerOpen, setDrawerOpen] = useState(false);

	// Build a lookup map: model id → ModelRow for card display
	const modelMap = useMemo(() => {
		const map = new Map<string, ModelRow>();
		for (const m of models) map.set(m.id, m);
		return map;
	}, [models]);

	const handleCreate = async (input: CreateAgentInput) => {
		const agent = await create(input);
		if (agent) {
			setDrawerOpen(false);
			refresh();
		}
	};

	return (
		<div className="flex flex-col gap-6">
			{/* Header */}
			<div className="flex items-center justify-between">
				<div>
					<h1 className="text-2xl font-bold tracking-tight">Agents</h1>
					<p className="text-muted-foreground text-sm mt-1">
						Create and manage your AI agents.
					</p>
				</div>
				<Button onClick={() => setDrawerOpen(true)}>
					<Plus className="size-4" />
					Create Agent
				</Button>
			</div>

			{/* Loading state */}
			{loading && (
				<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
					{Array.from({ length: 3 }).map((_, i) => (
						<Skeleton key={`skeleton-${i}`} className="h-48 rounded-xl" />
					))}
				</div>
			)}

			{/* Error state */}
			{error && (
				<div className="rounded-lg border border-destructive/50 bg-destructive/5 p-4 text-sm text-destructive">
					Failed to load agents: {error}
				</div>
			)}

			{/* Empty state */}
			{!loading && !error && agents.length === 0 && (
				<div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed py-16">
					<div className="flex size-14 items-center justify-center rounded-full bg-muted">
						<Bot className="size-7 text-muted-foreground" />
					</div>
					<div className="text-center">
						<h3 className="font-semibold">No agents yet</h3>
						<p className="text-muted-foreground text-sm mt-1 max-w-sm">
							Create your first AI agent to get started. You'll need to add a
							chat model in Settings first.
						</p>
					</div>
					<Button onClick={() => setDrawerOpen(true)} variant="outline">
						<Plus className="size-4" />
						Create Your First Agent
					</Button>
				</div>
			)}

			{/* Agent cards grid */}
			{!loading && !error && agents.length > 0 && (
				<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
					{agents.map((agent) => (
						<AgentCard
							key={agent.id}
							agent={agent}
							model={modelMap.get(agent.chat_model_id)}
						/>
					))}
				</div>
			)}

			{/* Create Agent Drawer */}
			<CreateAgentDrawer
				open={drawerOpen}
				onOpenChange={setDrawerOpen}
				onSubmit={handleCreate}
				submitting={creating}
			/>
		</div>
	);
}
