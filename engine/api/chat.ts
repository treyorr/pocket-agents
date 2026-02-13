/**
 * Chat API — streaming ephemeral conversations with agents.
 *
 * POST /api/agents/:id/chat
 *
 * Returns an AI SDK DataStream response via streamText().toDataStreamResponse().
 * Any useChat() client can connect. Messages are NOT persisted — the caller
 * sends the full conversation history each time.
 *
 * For durable, logged runs use POST /api/agents/:id/runs.
 *
 * @module api/chat
 */

import { type CoreMessage, streamText } from "ai";
import { resolveAgent } from "../runtime/resolve";
import { logger } from "../utils/logger";
import { createRunCallbacks } from "../runtime/executor";
import { RunService } from "./runs";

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

		// ── Durable Logging Optimization ────────────────────────
		// Even though it's the "ephemeral" chat endpoint, users want to see
		// these in the monitoring dashboard. We create a Run record and
		// use the same durable callbacks as the /runs endpoint.
		const run = await RunService.create({
			agent_id: params.id,
			input: { messages: body.messages },
		});
		const callbacks = createRunCallbacks({ runId: run.id });

		const result = streamText({
			model: resolved.model,
			system: resolved.systemPrompts.join("\n\n"),
			messages: body.messages as CoreMessage[],
			tools: resolved.tools,
			maxSteps: resolved.agentConfig.max_iterations ?? 10,
			temperature: resolved.agentConfig.temperature,
			onStepFinish: callbacks.onStepFinish,
			onFinish: callbacks.onFinish,
		});

		logger.info("Chat streaming started (durable)", {
			agentId: params.id,
			runId: run.id,
		});

		return result.toDataStreamResponse({
			headers: {
				"X-Run-Id": run.id,
			},
		});
	} catch (e) {
		const msg = e instanceof Error ? e.message : String(e);
		logger.error("Chat failed", { agentId: params.id, error: msg });
		return Response.json({ error: msg }, { status: 502 });
	}
}
