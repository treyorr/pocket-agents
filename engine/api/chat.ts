/**
 * Chat API — streaming ephemeral conversations with agents.
 *
 * POST /api/agents/:id/chat
 *
 * Returns AG-UI SSE via toServerSentEventsResponse(). Any useChat()
 * client can connect. Messages are NOT persisted — the caller sends
 * the full conversation history each time.
 *
 * For durable, logged runs use POST /api/agents/:id/runs.
 *
 * @module api/chat
 */

import type { AGUIEvent } from "@tanstack/ai";
import { chat, maxIterations, toServerSentEventsResponse } from "@tanstack/ai";
import { resolveAgent } from "../runtime/resolve";
import { logger } from "../utils/logger";

/** POST /api/agents/:id/chat — streaming ephemeral LLM conversation */
export async function handleChat(
	req: Request,
	params: { id: string },
): Promise<Response> {
	const body = await req.json();
	if (
		!body.messages ||
		!Array.isArray(body.messages) ||
		body.messages.length === 0
	) {
		return Response.json(
			{ error: "messages is required and must be a non-empty array" },
			{ status: 400 },
		);
	}

	// Extract last user message text for passive RAG injection
	const lastUserMsg = [...body.messages]
		.reverse()
		.find((m: { role: string }) => m.role === "user");

	try {
		const resolved = await resolveAgent(params.id, lastUserMsg?.content);

		const stream = chat({
			adapter: resolved.adapter,
			// biome-ignore lint/suspicious/noExplicitAny: messages come from client as ModelMessage-compatible objects
			messages: body.messages as any,
			tools: resolved.tools,
			systemPrompts:
				resolved.systemPrompts.length > 0 ? resolved.systemPrompts : undefined,
			agentLoopStrategy: maxIterations(
				resolved.agentConfig.max_iterations ?? 10,
			),
			modelOptions: resolved.modelOptions,
		});

		logger.info("Chat streaming started", { agentId: params.id });

		// Workaround: Some adapters (e.g. Ollama) emit TOOL_CALL_END with input but skip TOOL_CALL_ARGS.
		// The UI StreamProcessor needs TOOL_CALL_ARGS to populate the arguments string.
		const patchedStream = (async function* () {
			for await (const event of stream) {
				if (event.type === "TOOL_CALL_END" && event.input) {
					try {
						const argsString = JSON.stringify(event.input);
						yield {
							type: "TOOL_CALL_ARGS",
							toolCallId: event.toolCallId,
							delta: argsString,
							args: argsString,
							timestamp: Date.now(),
							model: event.model,
						} as AGUIEvent;
					} catch {
						// ignore serialization errors
					}
				}
				yield event;
			}
		})();

		return toServerSentEventsResponse(patchedStream);
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		logger.error("Chat failed", { agentId: params.id, error: msg });
		return Response.json({ error: msg }, { status: 502 });
	}
}
