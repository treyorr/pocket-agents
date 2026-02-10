/**
 * AgentDetailPage — shows full details for a single agent.
 * Reached via /agents/:agentId.
 *
 * Tabs: Overview | Chat (useChat() streaming) | Tools
 */

import { Link, useNavigate, useParams } from "@tanstack/react-router";
import {
	ArrowLeft,
	Bot,
	Clock,
	Cpu,
	Lock,
	MessageSquare,
	Pencil,
	Plus,
	Settings2,
	Trash2,
	Wrench,
	X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { AgentConfig } from "../../engine/shared/types";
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
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "../components/ui/dialog";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "../components/ui/select";
import { Separator } from "../components/ui/separator";
import { Skeleton } from "../components/ui/skeleton";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "../components/ui/tabs";
import { Textarea } from "../components/ui/textarea";
import { useAgent, useDeleteAgent, useUpdateAgent } from "../hooks/use-agents";
import { useCollections } from "../hooks/use-collections";
import { useModels } from "../hooks/use-models";
import {
	useAgentTools,
	useAttachTool,
	useDetachTool,
	useTools,
} from "../hooks/use-tools";

/** Format a unix-ms timestamp to locale date string */
function formatDate(ms: number): string {
	return new Date(ms).toLocaleDateString(undefined, {
		year: "numeric",
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
}

export function AgentDetailPage() {
	const { agentId } = useParams({ strict: false }) as { agentId: string };
	const { agent, loading, error } = useAgent(agentId);
	const { models } = useModels();
	const { remove, loading: deleting } = useDeleteAgent();
	const { update, loading: updating } = useUpdateAgent();
	const [confirmDelete, setConfirmDelete] = useState(false);
	const [editOpen, setEditOpen] = useState(false);

	// Resolve the agent's chat model
	const model = useMemo(
		() => models.find((m) => m.id === agent?.chat_model_id) ?? null,
		[models, agent],
	);

	// Parse agent config
	const config: AgentConfig = useMemo(() => {
		if (!agent?.config_json) return {};
		try {
			return JSON.parse(agent.config_json);
		} catch {
			return {};
		}
	}, [agent]);

	const navigate = useNavigate();

	const handleDelete = async () => {
		if (!agent) return;
		const ok = await remove(agent.id);
		if (ok) {
			await navigate({ to: "/agents" });
		}
	};

	if (loading) {
		return (
			<div className="flex flex-col gap-6">
				<Skeleton className="h-8 w-48" />
				<Skeleton className="h-64 rounded-xl" />
			</div>
		);
	}

	if (error || !agent) {
		return (
			<div className="flex flex-col items-center justify-center gap-4 py-16">
				<div className="text-center">
					<h2 className="text-lg font-semibold">Agent not found</h2>
					<p className="text-muted-foreground text-sm mt-1">
						{error || "The agent you're looking for doesn't exist."}
					</p>
				</div>
				<Button variant="outline" asChild>
					<Link to="/agents">
						<ArrowLeft className="size-4" />
						Back to Agents
					</Link>
				</Button>
			</div>
		);
	}

	const requiresKey = model?.provider !== "ollama";
	const missingKey = Boolean(requiresKey && model && !model.secret_id);

	return (
		<div className="flex flex-col gap-6">
			{/* Back link + header */}
			<div className="flex items-start justify-between gap-4">
				<div className="flex items-center gap-4">
					<Button variant="ghost" size="icon" asChild>
						<Link to="/agents">
							<ArrowLeft className="size-4" />
						</Link>
					</Button>
					<div className="flex items-start gap-3">
						<div className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
							<Bot className="size-6" />
						</div>
						<div>
							<h1 className="text-2xl font-bold tracking-tight">
								{agent.name}
							</h1>
							<p className="text-muted-foreground text-sm">
								{agent.description || "No description"}
							</p>
						</div>
					</div>
				</div>

				<div className="flex items-center gap-2">
					{model && (
						<Badge variant="outline" className="text-xs capitalize">
							{model.provider} / {model.name}
						</Badge>
					)}
					<Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
						<Pencil className="size-3.5" />
						Edit
					</Button>
					{!confirmDelete ? (
						<Button
							variant="outline"
							size="sm"
							onClick={() => setConfirmDelete(true)}
						>
							<Trash2 className="size-3.5" />
							Delete
						</Button>
					) : (
						<Button
							variant="destructive"
							size="sm"
							onClick={handleDelete}
							disabled={deleting}
						>
							{deleting ? "Deleting…" : "Confirm Delete"}
						</Button>
					)}
				</div>
			</div>

			{/* Tabs: Chat + Tools + Overview */}
			<Tabs defaultValue="overview" className="w-full">
				<TabsList>
					<TabsTrigger value="overview">
						<Settings2 className="size-3.5 mr-1.5" />
						Overview
					</TabsTrigger>
					<TabsTrigger value="tools">
						<Wrench className="size-3.5 mr-1.5" />
						Tools
					</TabsTrigger>
					<TabsTrigger value="chat">
						<MessageSquare className="size-3.5 mr-1.5" />
						Chat
					</TabsTrigger>
				</TabsList>

				{/* ── Chat Tab ──────────────────────────────────── */}
				<TabsContent value="chat" className="mt-4">
					<ChatPanel
						agentId={agent.id}
						agentName={agent.name}
						missingKey={missingKey}
					/>
				</TabsContent>

				{/* ── Tools Tab ─────────────────────────────────── */}
				<TabsContent value="tools" className="mt-4">
					<AgentToolsTab
						agentId={agent.id}
						knowledgeCollectionId={agent.knowledge_collection_id}
					/>
				</TabsContent>

				{/* ── Overview Tab ──────────────────────────────── */}
				<TabsContent value="overview" className="mt-4">
					<div className="flex flex-col gap-6">
						{/* Info cards */}
						<div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
							<Card>
								<CardHeader>
									<CardTitle className="flex items-center gap-2 text-sm">
										<Cpu className="size-4" />
										Chat Model
									</CardTitle>
								</CardHeader>
								<CardContent>
									{model ? (
										<div className="flex flex-col gap-2">
											<p className="font-medium">{model.name}</p>
											<Badge variant="outline" className="w-fit capitalize">
												{model.provider}
											</Badge>
										</div>
									) : (
										<p className="text-sm text-muted-foreground">
											Model not found (may have been deleted)
										</p>
									)}
								</CardContent>
							</Card>

							<Card>
								<CardHeader>
									<CardTitle className="flex items-center gap-2 text-sm">
										<Settings2 className="size-4" />
										Configuration
									</CardTitle>
								</CardHeader>
								<CardContent>
									<div className="flex flex-col gap-2 text-sm">
										<div className="flex justify-between">
											<span className="text-muted-foreground">Temperature</span>
											<span className="font-mono">
												{config.temperature ?? 0.7}
											</span>
										</div>
										<div className="flex justify-between">
											<span className="text-muted-foreground">Max Tokens</span>
											<span className="font-mono">
												{config.max_tokens ?? "Default"}
											</span>
										</div>
										<div className="flex justify-between">
											<span className="text-muted-foreground">Top P</span>
											<span className="font-mono">{config.top_p ?? 1}</span>
										</div>
									</div>
								</CardContent>
							</Card>

							<Card>
								<CardHeader>
									<CardTitle className="flex items-center gap-2 text-sm">
										<MessageSquare className="size-4" />
										Activity
									</CardTitle>
								</CardHeader>
								<CardContent>
									<div className="flex flex-col gap-2 text-sm">
										<div className="flex items-center gap-2">
											<div className="size-2 rounded-full bg-emerald-500" />
											<span className="font-medium">Ready</span>
										</div>
										<p className="text-muted-foreground text-xs">
											Runs and event timeline coming soon.
										</p>
									</div>
								</CardContent>
							</Card>
						</div>

						{/* System Prompt */}
						{config.system_prompt && (
							<Card>
								<CardHeader>
									<CardTitle className="text-sm">System Prompt</CardTitle>
									<CardDescription>
										The master prompt defining this agent's personality
									</CardDescription>
								</CardHeader>
								<CardContent>
									<div className="rounded-md bg-muted/50 p-4">
										<pre className="whitespace-pre-wrap text-sm font-mono leading-relaxed">
											{config.system_prompt}
										</pre>
									</div>
								</CardContent>
							</Card>
						)}

						{/* Timestamps */}
						<Separator />
						<div className="flex items-center gap-6 text-xs text-muted-foreground">
							<div className="flex items-center gap-1.5">
								<Clock className="size-3" />
								Created {formatDate(agent.created_at)}
							</div>
							<div className="flex items-center gap-1.5">
								<Clock className="size-3" />
								Updated {formatDate(agent.updated_at)}
							</div>
							<div className="font-mono text-xs">{agent.id}</div>
						</div>
					</div>
				</TabsContent>
			</Tabs>

			{/* Edit Agent Dialog */}
			{agent && (
				<EditAgentDialog
					agent={agent}
					config={config}
					open={editOpen}
					onOpenChange={setEditOpen}
					onUpdate={update}
					updating={updating}
				/>
			)}
		</div>
	);
}

// ── Edit Agent Dialog ───────────────────────────────────────

function EditAgentDialog({
	agent,
	config,
	open,
	onOpenChange,
	onUpdate,
	updating,
}: {
	agent: {
		id: string;
		name: string;
		description: string | null;
		chat_model_id: string;
		knowledge_collection_id: string | null;
		config_json: string | null;
	};
	config: AgentConfig;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onUpdate: (
		id: string,
		input: import("../../engine/shared/types").UpdateAgentInput,
	) => Promise<unknown>;
	updating: boolean;
}) {
	const { chatModels } = useModels();
	const { collections } = useCollections();

	const [name, setName] = useState(agent.name);
	const [description, setDescription] = useState(agent.description ?? "");
	const [chatModelId, setChatModelId] = useState(agent.chat_model_id);
	const [collectionId, setCollectionId] = useState(
		agent.knowledge_collection_id ?? "__none__",
	);
	const [systemPrompt, setSystemPrompt] = useState(config.system_prompt ?? "");
	const [temperature, setTemperature] = useState(
		String(config.temperature ?? "0.7"),
	);
	const [maxTokens, setMaxTokens] = useState(
		config.max_tokens ? String(config.max_tokens) : "",
	);
	const [topP, setTopP] = useState(String(config.top_p ?? "1"));

	// Reset form when dialog opens
	useEffect(() => {
		if (open) {
			setName(agent.name);
			setDescription(agent.description ?? "");
			setChatModelId(agent.chat_model_id);
			setCollectionId(agent.knowledge_collection_id ?? "__none__");
			setSystemPrompt(config.system_prompt ?? "");
			setTemperature(String(config.temperature ?? "0.7"));
			setMaxTokens(config.max_tokens ? String(config.max_tokens) : "");
			setTopP(String(config.top_p ?? "1"));
		}
	}, [open, agent, config]);

	const handleSave = async () => {
		const updates: import("../../engine/shared/types").UpdateAgentInput = {};

		if (name.trim() !== agent.name) updates.name = name.trim();
		if (description.trim() !== (agent.description ?? ""))
			updates.description = description.trim() || undefined;
		if (chatModelId !== agent.chat_model_id)
			updates.chat_model_id = chatModelId;
		if (collectionId !== (agent.knowledge_collection_id ?? "__none__")) {
			updates.knowledge_collection_id =
				collectionId === "__none__" ? null : collectionId;
		}

		const newConfig: AgentConfig = {};
		if (systemPrompt.trim()) newConfig.system_prompt = systemPrompt.trim();
		const tempVal = Number.parseFloat(temperature);
		if (!Number.isNaN(tempVal)) newConfig.temperature = tempVal;
		const maxTVal = maxTokens ? Number.parseInt(maxTokens, 10) : undefined;
		if (maxTVal && !Number.isNaN(maxTVal)) newConfig.max_tokens = maxTVal;
		const topPVal = Number.parseFloat(topP);
		if (!Number.isNaN(topPVal)) newConfig.top_p = topPVal;
		updates.config = newConfig;

		const result = await onUpdate(agent.id, updates);
		if (result) {
			onOpenChange(false);
		}
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
				<DialogHeader>
					<DialogTitle>Edit Agent</DialogTitle>
					<DialogDescription>
						Update agent configuration. Changes take effect immediately.
					</DialogDescription>
				</DialogHeader>
				<div className="flex flex-col gap-4">
					<div className="flex flex-col gap-2">
						<Label htmlFor="edit-name">Name</Label>
						<Input
							id="edit-name"
							value={name}
							onChange={(e) => setName(e.target.value)}
						/>
					</div>
					<div className="flex flex-col gap-2">
						<Label htmlFor="edit-desc">Description</Label>
						<Input
							id="edit-desc"
							value={description}
							onChange={(e) => setDescription(e.target.value)}
							placeholder="Optional description"
						/>
					</div>
					<div className="flex flex-col gap-2">
						<Label htmlFor="edit-model">Chat Model</Label>
						<Select value={chatModelId} onValueChange={setChatModelId}>
							<SelectTrigger id="edit-model">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{chatModels.map((m) => (
									<SelectItem key={m.id} value={m.id}>
										{m.name} ({m.provider})
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					<div className="flex flex-col gap-2">
						<Label htmlFor="edit-collection">Knowledge Collection</Label>
						<Select value={collectionId} onValueChange={setCollectionId}>
							<SelectTrigger id="edit-collection">
								<SelectValue placeholder="None" />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="__none__">None</SelectItem>
								{collections.map((c) => (
									<SelectItem key={c.id} value={c.id}>
										{c.name}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					<Separator />
					<div className="flex flex-col gap-2">
						<Label htmlFor="edit-system-prompt">System Prompt</Label>
						<Textarea
							id="edit-system-prompt"
							value={systemPrompt}
							onChange={(e) => setSystemPrompt(e.target.value)}
							placeholder="You are a helpful assistant..."
							rows={4}
						/>
					</div>
					<div className="grid grid-cols-3 gap-3">
						<div className="flex flex-col gap-2">
							<Label htmlFor="edit-temp">Temperature</Label>
							<Input
								id="edit-temp"
								type="number"
								step="0.1"
								min="0"
								max="2"
								value={temperature}
								onChange={(e) => setTemperature(e.target.value)}
							/>
						</div>
						<div className="flex flex-col gap-2">
							<Label htmlFor="edit-max-tokens">Max Tokens</Label>
							<Input
								id="edit-max-tokens"
								type="number"
								value={maxTokens}
								onChange={(e) => setMaxTokens(e.target.value)}
								placeholder="Default"
							/>
						</div>
						<div className="flex flex-col gap-2">
							<Label htmlFor="edit-top-p">Top P</Label>
							<Input
								id="edit-top-p"
								type="number"
								step="0.1"
								min="0"
								max="1"
								value={topP}
								onChange={(e) => setTopP(e.target.value)}
							/>
						</div>
					</div>
				</div>
				<DialogFooter>
					<Button variant="outline" onClick={() => onOpenChange(false)}>
						Cancel
					</Button>
					<Button onClick={handleSave} disabled={!name.trim() || updating}>
						{updating ? "Saving…" : "Save Changes"}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

// ── Agent Tools Tab ─────────────────────────────────────────

function AgentToolsTab({
	agentId,
	knowledgeCollectionId,
}: {
	agentId: string;
	knowledgeCollectionId: string | null;
}) {
	const { tools: agentTools, loading } = useAgentTools(agentId);
	const { tools: allTools } = useTools();
	const { attach, loading: attaching } = useAttachTool();
	const { detach } = useDetachTool();

	const attachedIds = new Set(agentTools.map((t) => t.id));
	const available = allTools.filter((t) => !attachedIds.has(t.id));

	const handleAttach = async (toolId: string) => {
		await attach(agentId, toolId);
	};

	const handleDetach = async (toolId: string) => {
		await detach(agentId, toolId);
	};

	/** Check if a tool is auto-attached via knowledge collection and cannot be removed */
	const isLockedTool = (toolName: string) =>
		toolName === "search_memory" && !!knowledgeCollectionId;

	return (
		<div className="flex flex-col gap-6">
			{/* Attached tools */}
			<div>
				<h3 className="text-sm font-medium mb-3">Attached Tools</h3>
				{loading ? (
					<div className="flex gap-3">
						<Skeleton className="h-16 w-full" />
						<Skeleton className="h-16 w-full" />
					</div>
				) : agentTools.length === 0 ? (
					<Card>
						<CardContent className="py-8 text-center">
							<Wrench className="size-8 text-muted-foreground mx-auto mb-2" />
							<p className="text-sm text-muted-foreground">
								No tools attached. Add tools below to enable function calling.
							</p>
						</CardContent>
					</Card>
				) : (
					<div className="grid grid-cols-1 gap-3 md:grid-cols-2">
						{agentTools.map((tool) => {
							const locked = isLockedTool(tool.name);
							return (
								<Card key={tool.id}>
									<CardContent className="flex items-center justify-between py-3 px-4">
										<div className="flex items-center gap-3">
											<Wrench className="size-4 text-muted-foreground" />
											<div>
												<p className="text-sm font-medium">{tool.name}</p>
												<p className="text-xs text-muted-foreground line-clamp-1">
													{tool.description}
												</p>
											</div>
										</div>
										<div className="flex items-center gap-2">
											{locked && (
												<span title="Auto-attached via Knowledge Collection">
													<Lock className="size-3.5 text-amber-500" />
												</span>
											)}
											{tool.requires_approval ? (
												<Badge variant="secondary" className="text-xs">
													HITL
												</Badge>
											) : null}
											<Badge variant="outline" className="text-xs capitalize">
												{tool.type}
											</Badge>
											<Button
												variant="ghost"
												size="icon"
												className="size-7"
												onClick={() => handleDetach(tool.id)}
												disabled={locked}
												title={
													locked
														? "Remove the Knowledge Collection first"
														: "Detach tool"
												}
											>
												<X className="size-3.5" />
											</Button>
										</div>
									</CardContent>
								</Card>
							);
						})}
					</div>
				)}
			</div>

			{/* Available tools to attach */}
			{available.length > 0 && (
				<div>
					<h3 className="text-sm font-medium mb-3">Available Tools</h3>
					<div className="grid grid-cols-1 gap-3 md:grid-cols-2">
						{available.map((tool) => (
							<Card key={tool.id} className="border-dashed">
								<CardContent className="flex items-center justify-between py-3 px-4">
									<div className="flex items-center gap-3">
										<Wrench className="size-4 text-muted-foreground" />
										<div>
											<p className="text-sm font-medium">{tool.name}</p>
											<p className="text-xs text-muted-foreground line-clamp-1">
												{tool.description}
											</p>
										</div>
									</div>
									<Button
										variant="outline"
										size="sm"
										onClick={() => handleAttach(tool.id)}
										disabled={attaching}
									>
										<Plus className="size-3.5" />
										Attach
									</Button>
								</CardContent>
							</Card>
						))}
					</div>
				</div>
			)}

			{allTools.length === 0 && (
				<p className="text-sm text-muted-foreground text-center py-4">
					No tools registered yet. Create tools in the Tools page first.
				</p>
			)}
		</div>
	);
}
