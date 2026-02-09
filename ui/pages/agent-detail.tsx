/**
 * AgentDetailPage — shows full details for a single agent.
 * Reached via /agents/:agentId.
 *
 * Tabs: Overview | Chat (HuggingFace-style inline chat per agent)
 */

import { Link, useNavigate, useParams } from "@tanstack/react-router";
import {
	ArrowLeft,
	Bot,
	Clock,
	Cpu,
	KeyRound,
	Loader2,
	MessageSquare,
	Pencil,
	Play,
	Plus,
	Send,
	Settings2,
	Trash2,
	Wrench,
	X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
	AgentConfig,
	ChatMessage,
	ChatResponse,
} from "../../engine/shared/types";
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
import { ScrollArea } from "../components/ui/scroll-area";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "../components/ui/select";
import { Separator } from "../components/ui/separator";
import { Skeleton } from "../components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs";
import { Textarea } from "../components/ui/textarea";
import { useAgent, useDeleteAgent, useUpdateAgent } from "../hooks/use-agents";
import { useCollections } from "../hooks/use-collections";
import { useModels } from "../hooks/use-models";
import { useAgentRuns } from "../hooks/use-runs";
import { useAgentTools, useAttachTool, useDetachTool, useTools } from "../hooks/use-tools";
import { apiPost } from "../lib/api";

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
				<div className="flex items-start gap-4">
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
							<p className="text-muted-foreground text-sm mt-0.5">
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
			<Tabs defaultValue="chat" className="w-full">
				<TabsList>
					<TabsTrigger value="chat">
						<MessageSquare className="size-3.5 mr-1.5" />
						Chat
					</TabsTrigger>
					<TabsTrigger value="tools">
						<Wrench className="size-3.5 mr-1.5" />
						Tools
					</TabsTrigger>
					<TabsTrigger value="overview">
						<Settings2 className="size-3.5 mr-1.5" />
						Overview
					</TabsTrigger>
				</TabsList>

				{/* ── Chat Tab ──────────────────────────────────── */}
				<TabsContent value="chat" className="mt-4">
					<AgentChatTab
						agentId={agent.id}
						agentName={agent.name}
						missingKey={missingKey}
					/>
				</TabsContent>

				{/* ── Tools Tab ─────────────────────────────────── */}
				<TabsContent value="tools" className="mt-4">
					<AgentToolsTab agentId={agent.id} />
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
	agent: { id: string; name: string; description: string | null; chat_model_id: string; knowledge_collection_id: string | null; config_json: string | null };
	config: AgentConfig;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onUpdate: (id: string, input: import("../../engine/shared/types").UpdateAgentInput) => Promise<unknown>;
	updating: boolean;
}) {
	const { chatModels } = useModels();
	const { collections } = useCollections();

	const [name, setName] = useState(agent.name);
	const [description, setDescription] = useState(agent.description ?? "");
	const [chatModelId, setChatModelId] = useState(agent.chat_model_id);
	const [collectionId, setCollectionId] = useState(agent.knowledge_collection_id ?? "__none__");
	const [systemPrompt, setSystemPrompt] = useState(config.system_prompt ?? "");
	const [temperature, setTemperature] = useState(String(config.temperature ?? "0.7"));
	const [maxTokens, setMaxTokens] = useState(config.max_tokens ? String(config.max_tokens) : "");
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

// ── Agent Chat Tab (inline, HuggingFace-style) ─────────────

interface DisplayMessage {
	role: "user" | "assistant";
	content: string;
}

function AgentChatTab({
	agentId,
	agentName,
	missingKey,
}: {
	agentId: string;
	agentName: string;
	missingKey: boolean;
}) {
	const [messages, setMessages] = useState<DisplayMessage[]>([]);
	const [input, setInput] = useState("");
	const [sending, setSending] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const messagesEndRef = useRef<HTMLDivElement>(null);
	const inputRef = useRef<HTMLTextAreaElement>(null);

	useEffect(() => {
		messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
	}, [messages]);

	const handleSend = useCallback(async () => {
		const text = input.trim();
		if (!text || sending) return;

		setInput("");
		setError(null);

		const userMsg: DisplayMessage = { role: "user", content: text };
		setMessages((prev) => [...prev, userMsg]);

		const apiMessages: ChatMessage[] = [
			...messages.map((m) => ({
				role: m.role as ChatMessage["role"],
				content: m.content,
			})),
			{ role: "user" as const, content: text },
		];

		setSending(true);
		try {
			const response = await apiPost<ChatResponse>(
				`/agents/${agentId}/chat`,
				{ messages: apiMessages },
			);
			setMessages((prev) => [
				...prev,
				{ role: "assistant", content: response.message.content },
			]);
		} catch (e) {
			const msg = e instanceof Error ? e.message : String(e);
			setError(msg);
		} finally {
			setSending(false);
			setTimeout(() => inputRef.current?.focus(), 50);
		}
	}, [input, agentId, sending, messages]);

	const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
		if (e.key === "Enter" && !e.shiftKey) {
			e.preventDefault();
			handleSend();
		}
	};

	return (
		<div className="flex flex-col rounded-xl border bg-card" style={{ height: "calc(100vh - 16rem)" }}>
			{missingKey && (
				<div className="border-b bg-amber-50/50 px-4 py-3 text-sm text-amber-900 flex items-center justify-between">
					<div className="flex items-center gap-2">
						<KeyRound className="size-4" />
						<span>
							This model has no API key linked. Add one in Settings.
						</span>
					</div>
					<Link to="/settings" className="text-xs underline">
						Open Settings
					</Link>
				</div>
			)}

			{/* Messages */}
			<ScrollArea className="flex-1 p-4">
				<div className="flex flex-col gap-4">
					{messages.length === 0 && (
						<div className="flex flex-col items-center gap-3 py-16 text-center">
							<Bot className="size-10 text-muted-foreground/50" />
							<div>
								<p className="font-medium text-muted-foreground">
									Chat with{" "}
									<span className="text-foreground">{agentName}</span>
								</p>
								<p className="text-sm text-muted-foreground mt-1">
									Type a message below to begin. Messages are ephemeral.
								</p>
							</div>
							<Badge variant="secondary" className="text-xs">
								Ephemeral — not persisted
							</Badge>
						</div>
					)}

					{messages.map((msg, i) => (
						<MessageBubble
							key={`msg-${i}-${msg.role}`}
							message={msg}
							agentName={agentName}
						/>
					))}

					{sending && (
						<div className="flex items-center gap-2 text-sm text-muted-foreground pl-10">
							<Loader2 className="size-4 animate-spin" />
							<span>{agentName} is thinking…</span>
						</div>
					)}

					{error && (
						<div className="rounded-lg border border-destructive/50 bg-destructive/5 p-3 text-sm text-destructive ml-10">
							{error}
						</div>
					)}

					<div ref={messagesEndRef} />
				</div>
			</ScrollArea>

			{/* Input area */}
			<div className="border-t p-4">
				<div className="flex items-end gap-2">
					<textarea
						ref={inputRef}
						value={input}
						onChange={(e) => setInput(e.target.value)}
						onKeyDown={handleKeyDown}
						placeholder={`Message ${agentName}…`}
						rows={1}
						className="flex-1 resize-none rounded-lg border bg-background px-3 py-2.5 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-[2.5rem] max-h-32 field-sizing-content"
						disabled={sending}
						autoFocus
					/>
					<Button
						onClick={handleSend}
						disabled={!input.trim() || sending}
						size="icon"
						className="shrink-0"
					>
						{sending ? (
							<Loader2 className="size-4 animate-spin" />
						) : (
							<Send className="size-4" />
						)}
					</Button>
				</div>
				<p className="text-xs text-muted-foreground mt-1.5">
					Press Enter to send, Shift+Enter for new line.
				</p>
			</div>
		</div>
	);
}

// ── Message Bubble ──────────────────────────────────────────

function MessageBubble({
	message,
	agentName,
}: {
	message: DisplayMessage;
	agentName: string;
}) {
	const isUser = message.role === "user";
	return (
		<div className={`flex gap-3 ${isUser ? "flex-row-reverse" : ""}`}>
			<div
				className={`flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-medium ${
					isUser
						? "bg-primary text-primary-foreground"
						: "bg-muted text-muted-foreground"
				}`}
			>
				{isUser ? "You" : <Bot className="size-4" />}
			</div>
			<div
				className={`rounded-xl px-4 py-2.5 max-w-[75%] text-sm leading-relaxed ${
					isUser ? "bg-primary text-primary-foreground" : "bg-muted"
				}`}
			>
				<p className="whitespace-pre-wrap break-words">{message.content}</p>
			</div>
		</div>
	);
}

// ── Agent Tools Tab ─────────────────────────────────────────

function AgentToolsTab({ agentId }: { agentId: string }) {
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
						{agentTools.map((tool) => (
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
										{tool.requires_approval ? (
											<Badge variant="secondary" className="text-xs">HITL</Badge>
										) : null}
										<Badge variant="outline" className="text-xs capitalize">
											{tool.type}
										</Badge>
										<Button
											variant="ghost"
											size="icon"
											className="size-7"
											onClick={() => handleDetach(tool.id)}
										>
											<X className="size-3.5" />
										</Button>
									</div>
								</CardContent>
							</Card>
						))}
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
