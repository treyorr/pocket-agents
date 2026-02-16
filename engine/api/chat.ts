/**
 * Chat API — streaming ephemeral conversations with agents.
 *
 * POST /api/agents/:id/chat
 *
 * Returns an AI SDK UI message stream response via
 * streamText().toUIMessageStreamResponse().
 * Any useChat() client can connect. Messages are NOT persisted — the caller
 * sends the full conversation history each time.
 *
 * For durable, logged runs use POST /api/agents/:id/runs.
 *
 * @module api/chat
 */

import {
	type ModelMessage,
	type UIMessage,
	convertToModelMessages,
	stepCountIs,
	streamText,
} from "ai";
import { createRunCallbacks } from "../runtime/executor";
import { resolveAgent } from "../runtime/resolve";
import { logger } from "../utils/logger";
import { RunService } from "./runs";

/** POST /api/agents/:id/chat — streaming ephemeral LLM conversation */
export async function handleChat(
	req: Request,
	params: { id: string },
): Promise<Response> {
	const body = (await req.json()) as { messages?: UIMessage[] };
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

	// Extract last user text for passive RAG injection.
	const lastUserText = [...body.messages]
		.reverse()
		.find((m) => m.role === "user")
		?.parts.find((p) => p.type === "text")?.text;

	try {
		const resolved = await resolveAgent(params.id, lastUserText);
		const modelMessages = (await convertToModelMessages(
			body.messages,
		)) as ModelMessage[];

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
			messages: modelMessages,
			tools: resolved.tools,
			stopWhen: stepCountIs(resolved.agentConfig.max_iterations ?? 10),
			temperature: resolved.agentConfig.temperature,
			onStepFinish: callbacks.onStepFinish,
			onFinish: callbacks.onFinish,
		});

		logger.info("Chat streaming started (durable)", {
			agentId: params.id,
			runId: run.id,
		});

		return result.toUIMessageStreamResponse({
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
