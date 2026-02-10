/**
 * ReplayPanel — streams a stored run's AG-UI events through useChat().
 *
 * Creates a custom ConnectionAdapter via stream() that does
 * GET /api/runs/:id/replay and parses the SSE response.
 * useChat() processes the AG-UI events into UIMessage objects
 * exactly like a live session — same text, tool calls, thinking.
 *
 * Read-only: no input field. Auto-triggers on mount.
 *
 * @module components/chat/replay-panel
 */

import type { AGUIEvent } from "@tanstack/ai";
import { stream, useChat } from "@tanstack/ai-react";
import { Bot, CheckCircle2, Loader2, Play, XCircle } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "../ui/badge";
import { ScrollArea } from "../ui/scroll-area";
import { MessageParts } from "./message-parts";

interface ReplayPanelProps {
	runId: string;
}

/**
 * Parse an SSE response body into an async generator of AG-UI events.
 * Format: `data: {json}\n\n` terminated by `data: [DONE]\n\n`.
 */
async function* parseSSEResponse(
	response: Response,
): AsyncGenerator<AGUIEvent> {
	const body = response.body;
	if (!body) return;
	const reader = body.getReader();
	const decoder = new TextDecoder();
	let buffer = "";

	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;

			buffer += decoder.decode(value, { stream: true });
			const lines = buffer.split("\n");
			buffer = lines.pop() ?? "";

			for (const line of lines) {
				const trimmed = line.trim();
				if (!trimmed.startsWith("data: ")) continue;

				const data = trimmed.slice(6);
				if (data === "[DONE]") return;

				try {
					yield JSON.parse(data) as AGUIEvent;
				} catch {
					// Skip malformed lines
				}
			}
		}
	} finally {
		reader.releaseLock();
	}
}

/**
 * Build a ConnectionAdapter that fetches GET /api/runs/:id/replay
 * and yields AG-UI events. Ignores the messages param (replay is read-only).
 */
function createReplayConnection(runId: string) {
	return stream(async function* () {
		const response = await fetch(`/api/runs/${runId}/replay`, {
			headers: { Accept: "text/event-stream" },
		});

		if (!response.ok) {
			throw new Error(
				`Replay failed: ${response.status} ${response.statusText}`,
			);
		}

		yield* parseSSEResponse(response);
	});
}

export function ReplayPanel({ runId }: ReplayPanelProps) {
	const connection = useMemo(() => createReplayConnection(runId), [runId]);
	const triggered = useRef(false);
	const [replayDone, setReplayDone] = useState(false);

	const { messages, sendMessage, isLoading, error } = useChat({
		id: `replay-${runId}`,
		connection,
		onFinish: useCallback(() => setReplayDone(true), []),
	});

	const messagesEndRef = useRef<HTMLDivElement>(null);

	// Auto-trigger replay on mount (send empty message to kick off the adapter)
	useEffect(() => {
		if (triggered.current) return;
		triggered.current = true;
		sendMessage("").catch(() => {
			// Error surfaced via useChat error state
		});
	}, [sendMessage]);

	// Auto-scroll on new messages
	// biome-ignore lint/correctness/useExhaustiveDependencies: intentional — scroll on message count and loading changes
	useEffect(() => {
		messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
	}, [messages.length, isLoading]);

	// Filter out the empty trigger message from the user
	const visibleMessages = messages.filter(
		(m) =>
			!(
				m.role === "user" &&
				m.parts.every(
					(p) =>
						p.type === "text" && !(p as { content: string }).content?.trim(),
				)
			),
	);

	return (
		<div className="flex flex-col h-full max-h-[70vh]">
			{/* Replay header */}
			<div className="flex items-center justify-between border-b px-4 py-3">
				<div className="flex items-center gap-2 text-sm">
					<Play className="size-4 text-primary" />
					<span className="font-medium">Replaying run</span>
					<code className="text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
						{runId}
					</code>
				</div>
				{replayDone && (
					<Badge className="bg-emerald-500/15 text-emerald-700 border-emerald-300">
						<CheckCircle2 className="size-3 mr-1" />
						Complete
					</Badge>
				)}
				{isLoading && !replayDone && (
					<Badge variant="secondary">
						<Loader2 className="size-3 mr-1 animate-spin" />
						Streaming
					</Badge>
				)}
			</div>

			{/* Message list */}
			<ScrollArea className="flex-1 p-4">
				<div className="flex flex-col gap-4">
					{visibleMessages.length === 0 && isLoading && (
						<div className="flex flex-col items-center gap-3 py-16 text-center">
							<Loader2 className="size-8 animate-spin text-muted-foreground" />
							<p className="text-sm text-muted-foreground">
								Loading replay events…
							</p>
						</div>
					)}

					{visibleMessages.length === 0 &&
						!isLoading &&
						!error &&
						!replayDone && (
							<div className="flex flex-col items-center gap-3 py-16 text-center">
								<Play className="size-8 text-muted-foreground" />
								<p className="text-sm text-muted-foreground">
									Preparing replay…
								</p>
							</div>
						)}

					{visibleMessages.map((message) => {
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
										<MessageParts parts={message.parts} />
									)}
								</div>
							</div>
						);
					})}

					{error && (
						<div className="rounded-lg border border-destructive/50 bg-destructive/5 p-3 text-sm text-destructive flex items-center gap-2">
							<XCircle className="size-4 shrink-0" />
							{error.message}
						</div>
					)}

					{replayDone && visibleMessages.length > 0 && (
						<div className="flex items-center justify-center gap-2 py-4 text-sm text-muted-foreground">
							<CheckCircle2 className="size-4 text-emerald-500" />
							Replay complete
						</div>
					)}

					<div ref={messagesEndRef} />
				</div>
			</ScrollArea>
		</div>
	);
}
