/**
 * ChatPanel — streaming chat UI backed by TanStack AI useChat().
 *
 * Connects to POST /api/agents/:id/chat via fetchServerSentEvents().
 * Renders message list, input field, loading state, auto-scrolls.
 *
 * Props:
 *   agentId (required) — agent to chat with
 *   agentName — display name for empty state / placeholder
 *   missingKey — show API key warning banner
 *
 * @module components/chat/chat-panel
 */

import { fetchServerSentEvents, useChat } from "@tanstack/ai-react";
import { Bot, KeyRound, Loader2, Send } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { ScrollArea } from "../ui/scroll-area";
import { MessageParts } from "./message-parts";

interface ChatPanelProps {
	agentId: string;
	agentName?: string;
	missingKey?: boolean;
}

export function ChatPanel({
	agentId,
	agentName = "Agent",
	missingKey,
}: ChatPanelProps) {
	const connection = useMemo(
		() => fetchServerSentEvents(`/api/agents/${agentId}/chat`),
		[agentId],
	);

	const {
		messages,
		sendMessage,
		addToolApprovalResponse,
		isLoading,
		status,
		error,
	} = useChat({ id: agentId, connection });

	const [input, setInput] = useState("");
	const messagesEndRef = useRef<HTMLDivElement>(null);
	const inputRef = useRef<HTMLTextAreaElement>(null);

	// Auto-scroll on new messages or streaming state changes
	// biome-ignore lint/correctness/useExhaustiveDependencies: intentional — scroll on message count and loading changes
	useEffect(() => {
		messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
	}, [messages.length, isLoading]);

	const handleSend = async () => {
		const text = input.trim();
		if (!text || isLoading) return;
		setInput("");
		try {
			await sendMessage(text);
		} catch {
			// useChat surfaces errors via its `error` state
		}
		setTimeout(() => inputRef.current?.focus(), 50);
	};

	const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
		if (e.key === "Enter" && !e.shiftKey) {
			e.preventDefault();
			handleSend();
		}
	};

	const handleApprove = (approvalId: string) => {
		addToolApprovalResponse({ id: approvalId, approved: true });
	};

	const handleDeny = (approvalId: string) => {
		addToolApprovalResponse({ id: approvalId, approved: false });
	};

	// Show thinking indicator only while waiting for first token
	const showThinking = status === "submitted";

	return (
		<div
			className="flex flex-col rounded-xl border bg-card"
			style={{ height: "calc(100vh - 16rem)" }}
		>
			{missingKey && (
				<div className="border-b bg-amber-50/50 px-4 py-3 text-sm text-amber-900 flex items-center gap-2">
					<KeyRound className="size-4" />
					<span>This model has no API key linked. Add one in Settings.</span>
				</div>
			)}

			{/* Message list */}
			<ScrollArea className="flex-1 p-4">
				<div className="flex flex-col gap-4">
					{messages.length === 0 && !isLoading && (
						<div className="flex flex-col items-center gap-3 py-16 text-center">
							<Bot className="size-10 text-black" />
							<div>
								<p className="font-medium text-foreground">
									Chat with <span className="text-foreground">{agentName}</span>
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

					{messages.map((message) => {
						const isUser = message.role === "user";
						return (
							<div
								key={message.id}
								className={`flex gap-3 ${isUser ? "flex-row-reverse" : ""}`}
							>
								{/* Avatar */}
								<div
									className={`flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-medium ${
										isUser
											? "bg-primary text-primary-foreground"
											: "bg-muted text-muted-foreground"
									}`}
								>
									{isUser ? "You" : <Bot className="size-4" />}
								</div>

								{/* Content */}
								<div
									className={`rounded-xl px-4 py-2.5 max-w-[75%] text-sm leading-relaxed ${
										isUser ? "bg-primary text-primary-foreground" : "bg-muted"
									}`}
								>
									{isUser ? (
										<p className="whitespace-pre-wrap break-words">
											{message.parts
												.filter((p) => p.type === "text")
												.map((p) => (p as { content: string }).content)
												.join("")}
										</p>
									) : (
										<MessageParts
											parts={message.parts}
											onApprove={handleApprove}
											onDeny={handleDeny}
										/>
									)}
								</div>
							</div>
						);
					})}

					{showThinking && (
						<div className="flex items-center gap-2 text-sm text-muted-foreground pl-10">
							<Loader2 className="size-4 animate-spin" />
							<span>{agentName} is thinking…</span>
						</div>
					)}

					{error && (
						<div className="rounded-lg border border-destructive/50 bg-destructive/5 p-3 text-sm text-destructive ml-10">
							{error.message}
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
						disabled={isLoading}
					/>
					<Button
						onClick={handleSend}
						disabled={!input.trim() || isLoading}
						size="icon"
						className="shrink-0"
					>
						{isLoading ? (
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
