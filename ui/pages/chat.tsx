/**
 * ChatPage — ephemeral chat interface for talking to agents.
 * Users pick an agent, then have a back-and-forth conversation.
 * Messages are kept client-side only (not persisted — matches the ephemeral chat API).
 */

import { Bot, KeyRound, Loader2, MessageSquare, Send } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
	AgentRow,
	ChatMessage,
	ChatResponse,
	ModelRow,
} from "../../engine/shared/types";
import { Link } from "@tanstack/react-router";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "../components/ui/card";
import { ScrollArea } from "../components/ui/scroll-area";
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
import { apiPost } from "../lib/api";

// ── Types ───────────────────────────────────────────────────

interface DisplayMessage {
	role: "user" | "assistant";
	content: string;
}

// ── Page ────────────────────────────────────────────────────

export function ChatPage() {
	const { agents, loading: agentsLoading } = useAgents();
	const { models } = useModels();
	const [selectedAgentId, setSelectedAgentId] = useState<string>("");
	const [messages, setMessages] = useState<DisplayMessage[]>([]);
	const [input, setInput] = useState("");
	const [sending, setSending] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const messagesEndRef = useRef<HTMLDivElement>(null);
	const inputRef = useRef<HTMLTextAreaElement>(null);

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
	const missingKey = Boolean(requiresKey && selectedModel && !selectedModel.secret_id);

	// Auto-scroll to bottom on new messages
	useEffect(() => {
		messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
	}, [messages]);

	// Clear chat when switching agents
	const handleAgentChange = useCallback((id: string) => {
		setSelectedAgentId(id);
		setMessages([]);
		setError(null);
	}, []);

	// Send a message to the agent
	const handleSend = useCallback(async () => {
		const text = input.trim();
		if (!text || !selectedAgentId || sending) return;

		setInput("");
		setError(null);

		// Add user message to display
		const userMsg: DisplayMessage = { role: "user", content: text };
		setMessages((prev) => [...prev, userMsg]);

		// Build the full message history for the API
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
				`/agents/${selectedAgentId}/chat`,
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
			// Re-focus input after response
			setTimeout(() => inputRef.current?.focus(), 50);
		}
	}, [input, selectedAgentId, sending, messages]);

	// Handle Enter key (Shift+Enter for new line)
	const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
		if (e.key === "Enter" && !e.shiftKey) {
			e.preventDefault();
			handleSend();
		}
	};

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
					<Select value={selectedAgentId} onValueChange={handleAgentChange}>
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
				<div className="flex flex-1 flex-col min-h-0 rounded-xl border bg-card">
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
											Start a conversation with{" "}
											<span className="text-foreground">
												{selectedAgent?.name}
											</span>
										</p>
										<p className="text-sm text-muted-foreground mt-1">
											Type a message below to begin.
										</p>
									</div>
								</div>
							)}

							{messages.map((msg, i) => (
								<MessageBubble
									key={`msg-${i}-${msg.role}`}
									message={msg}
									agentName={selectedAgent?.name ?? "Agent"}
								/>
							))}

							{sending && (
								<div className="flex items-center gap-2 text-sm text-muted-foreground pl-10">
									<Loader2 className="size-4 animate-spin" />
									<span>{selectedAgent?.name} is thinking…</span>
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
								placeholder={`Message ${selectedAgent?.name ?? "agent"}…`}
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
			)}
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
