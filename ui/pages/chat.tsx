/**
 * ChatPage — ephemeral chat interface for talking to agents.
 * Users pick an agent, then have a back-and-forth conversation.
 * Uses ChatPanel (useChat + fetchServerSentEvents) for streaming.
 */

import { Link } from "@tanstack/react-router";
import { Bot, MessageSquare } from "lucide-react";
import { useMemo, useState } from "react";
import type { AgentRow, ModelRow } from "../../engine/shared/types";
import { ChatPanel } from "../components/chat/chat-panel";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "../components/ui/card";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "../components/ui/select";
import { Skeleton } from "../components/ui/skeleton";
import { useAgents } from "../hooks/use-agents";
import { useModels } from "../hooks/use-models";

// ── Page ────────────────────────────────────────────────────

export function ChatPage() {
	const { agents, loading: agentsLoading } = useAgents();
	const { models } = useModels();
	const [selectedAgentId, setSelectedAgentId] = useState<string>("");

	// Resolve selected agent + model for display
	const selectedAgent = useMemo(
		() => agents.find((a) => a.id === selectedAgentId) ?? null,
		[agents, selectedAgentId],
	);
	const selectedModel = useMemo(
		() => models.find((m) => m.id === selectedAgent?.chat_model_id) ?? null,
		[models, selectedAgent],
	);
	const requiresKey = selectedModel?.provider !== "ollama";
	const missingKey = Boolean(
		requiresKey && selectedModel && !selectedModel.secret_id,
	);

	return (
		<div className="flex flex-col gap-4 h-[calc(100vh-6rem)]">
			{/* Header: agent picker */}
			<div className="flex items-center justify-between gap-4 shrink-0">
				<div>
					<h1 className="text-2xl font-bold tracking-tight">Chat</h1>
					<p className="text-muted-foreground text-sm mt-0.5">
						Ephemeral chat for quick testing. Messages are not persisted.
					</p>
				</div>
				<div className="flex items-center gap-3">
					<Badge variant="secondary" className="text-xs">
						Ephemeral
					</Badge>
					{selectedModel && (
						<Badge variant="outline" className="text-xs capitalize">
							{selectedModel.provider} / {selectedModel.name}
						</Badge>
					)}
					<Select value={selectedAgentId} onValueChange={setSelectedAgentId}>
						<SelectTrigger className="w-56">
							<SelectValue placeholder="Select an agent…" />
						</SelectTrigger>
						<SelectContent>
							{agentsLoading ? (
								<div className="p-2 text-sm text-muted-foreground">
									Loading…
								</div>
							) : agents.length === 0 ? (
								<div className="p-2 text-sm text-muted-foreground">
									No agents. Create one first.
								</div>
							) : (
								agents.map((agent) => (
									<SelectItem key={agent.id} value={agent.id}>
										<div className="flex items-center gap-2">
											<Bot className="size-3.5" />
											{agent.name}
										</div>
									</SelectItem>
								))
							)}
						</SelectContent>
					</Select>
				</div>
			</div>

			{/* Chat area */}
			{!selectedAgentId ? (
				<EmptyState agents={agents} models={models} loading={agentsLoading} />
			) : (
				<ChatPanel
					key={selectedAgentId}
					agentId={selectedAgentId}
					agentName={selectedAgent?.name}
					missingKey={missingKey}
				/>
			)}
		</div>
	);
}

// ── Empty State ─────────────────────────────────────────────

function EmptyState({
	agents,
	models,
	loading,
}: {
	agents: AgentRow[];
	models: ModelRow[];
	loading: boolean;
}) {
	if (loading) {
		return (
			<div className="flex-1 flex items-center justify-center">
				<Skeleton className="h-48 w-96 rounded-xl" />
			</div>
		);
	}

	const hasAgents = agents.length > 0;
	const hasModels = models.length > 0;

	return (
		<div className="flex-1 flex items-center justify-center">
			<Card className="max-w-md w-full">
				<CardHeader className="text-center">
					<div className="mx-auto flex size-14 items-center justify-center rounded-full bg-muted mb-2">
						<MessageSquare className="size-7 text-muted-foreground" />
					</div>
					<CardTitle>Start a Conversation</CardTitle>
					<CardDescription>
						{!hasModels
							? "Add an LLM model in Settings first, then create an agent to chat with."
							: !hasAgents
								? "Create an agent on the Agents page, then come back here to chat."
								: "Select an agent from the dropdown above to begin chatting."}
					</CardDescription>
				</CardHeader>
				{(!hasModels || !hasAgents) && (
					<CardContent className="flex justify-center gap-2">
						{!hasModels && (
							<Button variant="outline" size="sm" asChild>
								<Link to="/settings">Go to Settings</Link>
							</Button>
						)}
						{hasModels && !hasAgents && (
							<Button variant="outline" size="sm" asChild>
								<Link to="/agents">Create Agent</Link>
							</Button>
						)}
					</CardContent>
				)}
			</Card>
		</div>
	);
}
